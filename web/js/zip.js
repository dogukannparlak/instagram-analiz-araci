// Küçük ZIP okuyucu: yalnız gereken HTML dosyalarını açar (kütüphane yok).
// Merkez dizini dosyanın sonundan okur; büyük (ZIP64) arşivleri de destekler.
// Sıkıştırma: 0 (stored) ve 8 (deflate, tarayıcının DecompressionStream'i ile).
const instagramZip = (() => {
    const SIG_EOCD = 0x06054b50;
    const SIG_EOCD64 = 0x06064b50;
    const SIG_EOCD64_LOC = 0x07064b50;
    const SIG_CDH = 0x02014b50;
    const SIG_LFH = 0x04034b50;

    async function readBytes(file, start, length) {
        const buf = await file.slice(start, start + length).arrayBuffer();
        return new DataView(buf);
    }

    function u64(view, offset) {
        return view.getUint32(offset, true) + view.getUint32(offset + 4, true) * 2 ** 32;
    }

    async function findCentralDirectory(file) {
        const tailSize = Math.min(file.size, 65557);
        const tailStart = file.size - tailSize;
        const tail = await readBytes(file, tailStart, tailSize);

        let eocd = -1;
        for (let i = tailSize - 22; i >= 0; i -= 1) {
            if (tail.getUint32(i, true) === SIG_EOCD) {
                eocd = i;
                break;
            }
        }
        if (eocd < 0) {
            throw new Error('zip: end of central directory not found');
        }

        let count = tail.getUint16(eocd + 10, true);
        let size = tail.getUint32(eocd + 12, true);
        let offset = tail.getUint32(eocd + 16, true);

        const locatorPos = eocd - 20;
        if (locatorPos >= 0 && tail.getUint32(locatorPos, true) === SIG_EOCD64_LOC) {
            const eocd64Offset = u64(tail, locatorPos + 8);
            const rec = await readBytes(file, eocd64Offset, 56);
            if (rec.getUint32(0, true) === SIG_EOCD64) {
                count = u64(rec, 32);
                size = u64(rec, 40);
                offset = u64(rec, 48);
            }
        }
        return { count, size, offset };
    }

    async function listEntries(file) {
        const { size, offset } = await findCentralDirectory(file);
        const cd = await readBytes(file, offset, size);
        const decoder = new TextDecoder('utf-8');
        const entries = [];
        let p = 0;

        // count'a güvenme: bazı araçlar 65535'ten fazla girişte sayıyı yanlış yazar
        while (p + 46 <= cd.byteLength) {
            if (cd.getUint32(p, true) !== SIG_CDH) {
                break;
            }
            const method = cd.getUint16(p + 10, true);
            let compressedSize = cd.getUint32(p + 20, true);
            let uncompressedSize = cd.getUint32(p + 24, true);
            const nameLen = cd.getUint16(p + 28, true);
            const extraLen = cd.getUint16(p + 30, true);
            const commentLen = cd.getUint16(p + 32, true);
            let localOffset = cd.getUint32(p + 42, true);
            const name = decoder.decode(new Uint8Array(cd.buffer, cd.byteOffset + p + 46, nameLen));

            // ZIP64 ek alanı: yalnız 0xFFFFFFFF olan alanlar sırayla yazılır
            let e = p + 46 + nameLen;
            const extraEnd = e + extraLen;
            while (e + 4 <= extraEnd) {
                const id = cd.getUint16(e, true);
                const len = cd.getUint16(e + 2, true);
                if (id === 0x0001) {
                    let q = e + 4;
                    if (uncompressedSize === 0xffffffff) { uncompressedSize = u64(cd, q); q += 8; }
                    if (compressedSize === 0xffffffff) { compressedSize = u64(cd, q); q += 8; }
                    if (localOffset === 0xffffffff) { localOffset = u64(cd, q); }
                }
                e += 4 + len;
            }

            entries.push({ name, method, compressedSize, uncompressedSize, localOffset });
            p = extraEnd + commentLen;
        }
        return entries;
    }

    async function readEntryText(file, entry) {
        const header = await readBytes(file, entry.localOffset, 30);
        if (header.getUint32(0, true) !== SIG_LFH) {
            throw new Error('zip: bad local header for ' + entry.name);
        }
        const dataStart = entry.localOffset + 30 + header.getUint16(26, true) + header.getUint16(28, true);
        const blob = file.slice(dataStart, dataStart + entry.compressedSize);

        if (entry.method === 0) {
            return blob.text();
        }
        if (entry.method === 8 && typeof DecompressionStream === 'function') {
            const stream = blob.stream().pipeThrough(new DecompressionStream('deflate-raw'));
            return new Response(stream).text();
        }
        throw new Error('zip: unsupported compression ' + entry.method);
    }

    // Arşivden filter'a uyan dosyaları { name, text } olarak döndürür.
    async function extract(file, filter) {
        const entries = (await listEntries(file)).filter((entry) => !entry.name.endsWith('/') && filter(entry.name));
        const result = [];
        for (const entry of entries) {
            result.push({ name: entry.name, text: await readEntryText(file, entry) });
        }
        return result;
    }

    async function listNames(file) {
        return (await listEntries(file)).map((entry) => entry.name);
    }

    return { extract, listNames };
})();
