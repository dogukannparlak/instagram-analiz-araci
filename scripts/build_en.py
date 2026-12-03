#!/usr/bin/env python3
"""Generate the English static page from the Turkish HTML and dictionaries."""

import argparse
from html import escape
from html.parser import HTMLParser
import json
from pathlib import Path
import re
from urllib.parse import urlsplit


WEB = Path(__file__).resolve().parents[1] / "web"
EN_URL = "https://instagramanaliz.dogukanparlak.com/en/"


class EnglishPage(HTMLParser):
    def __init__(self, source, messages):
        super().__init__(convert_charrefs=False)
        self.source = source
        self.messages = messages
        self.edits = []
        self.offsets = [0]
        for line in source.splitlines(keepends=True):
            self.offsets.append(self.offsets[-1] + len(line))
        self.content = None
        self.feed(source)
        self.close()
        if self.content:
            raise ValueError(f"Unclosed localized element: {self.content[0]}")

    def source_offset(self):
        line, column = self.getpos()
        return self.offsets[line - 1] + column

    def handle_starttag(self, tag, attrs):
        self.localize_tag(tag, dict(attrs))

    def handle_startendtag(self, tag, attrs):
        self.localize_tag(tag, dict(attrs), suffix=" />")

    def localize_tag(self, tag, attrs, suffix=">"):
        if self.content:
            return

        localized = attrs.copy()
        bindings = dict(binding.split(":", 1) for binding in attrs.get("data-i18n-attr", "").split(";") if binding)
        for attribute, key in bindings.items():
            localized[attribute] = self.messages[key]

        if tag == "html":
            localized["lang"] = "en"
        if tag == "link" and attrs.get("rel") == "canonical":
            localized["href"] = EN_URL
        if tag == "meta" and attrs.get("property") == "og:url":
            localized["content"] = EN_URL

        for attribute in ("href", "src"):
            value = localized.get(attribute)
            if value and attribute not in bindings:
                url = urlsplit(value)
                if url.path and url.path != "./" and not (url.scheme or value.startswith("/")):
                    localized[attribute] = "../" + value

        start = self.source_offset()
        end = start + len(self.get_starttag_text())
        if localized != attrs:
            attributes = "".join(
                f" {name}" if value is None else f' {name}="{escape(value, quote=True)}"'
                for name, value in localized.items()
            )
            self.edits.append((start, end, f"<{tag}{attributes}{suffix}"))

        if "data-i18n" in attrs:
            self.content = (tag, end, escape(self.messages[attrs["data-i18n"]]))
        elif "data-i18n-html" in attrs:
            key = attrs["data-i18n-html"]
            markup = self.messages[key]
            if re.search(r"<(?!/?(?:b|strong)>)", markup, re.IGNORECASE):
                raise ValueError(f"Unsupported translation markup: {key}")
            self.content = (tag, end, markup)
        elif tag == "script" and attrs.get("type") == "application/ld+json":
            self.content = (tag, end, None)

    def handle_endtag(self, tag):
        if not self.content or self.content[0] != tag:
            return

        _, start, replacement = self.content
        end = self.source_offset()
        if replacement is None:
            schema = json.loads(self.source[start:end])
            schema.update(
                name=self.messages["seo.name"],
                description=self.messages["seo.schemaDescription"],
                url=EN_URL,
                inLanguage="en",
                browserRequirements=self.messages["seo.browserRequirements"],
            )
            replacement = "\n" + json.dumps(schema, ensure_ascii=False, indent=2).replace("<", r"\u003c") + "\n    "
        self.edits.append((start, end, replacement))
        self.content = None

    def render(self):
        output = self.source
        for start, end, replacement in reversed(self.edits):
            output = output[:start] + replacement + output[end:]
        return output


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="fail if the English page needs regeneration")
    args = parser.parse_args()
    tr = json.loads((WEB / "i18n/tr.json").read_text(encoding="utf-8"))
    en = json.loads((WEB / "i18n/en.json").read_text(encoding="utf-8"))
    if tr.keys() != en.keys():
        parser.exit(1, "Translation keys differ between tr.json and en.json.\n")

    source = (WEB / "index.html").read_text(encoding="utf-8")
    page = EnglishPage(source, en).render()
    target = WEB / "en/index.html"
    if args.check:
        if not target.is_file() or target.read_bytes() != page.encode("utf-8"):
            parser.exit(1, "web/en/index.html is out of date. Run python3 scripts/build_en.py.\n")
        return

    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(page.encode("utf-8"))


if __name__ == "__main__":
    main()
