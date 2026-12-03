const { lang, t, formatNumber, formatCount, loadI18n, applyI18n } = instagramI18n;

class InstagramAnalyzer {
    constructor() {
        this.followers = [];
        this.following = [];
        this.notFollowingBack = [];
        this.mutualFollowers = [];
        this.connections = {
            blocked: [],
            close_friends: [],
            removed_suggestions: [],
            pending_requests: [],
            recent_requests: [],
            recently_unfollowed: [],
            hide_story: [],
        };
        this.crossAnalysis = {
            blockedInFollowers: [],
            blockedInFollowing: [],
            closeFriendsNotFollowing: [],
            stillFollowingAfterUnfollow: [],
        };
        this.connectionLabels = {
            followers: t('feature.followers'),
            following: t('feature.following'),
            blocked: t('feature.blocked'),
            close_friends: t('feature.close_friends'),
            removed_suggestions: t('feature.removed_suggestions'),
            pending_requests: t('feature.pending_requests'),
            recent_requests: t('connection.recent_requests'),
            recently_unfollowed: t('connection.recently_unfollowed'),
            hide_story: t('connection.hide_story'),
        };
        this.tabLists = {
            followers: 'followersList',
            following: 'followingList',
            notFollowing: 'notFollowingList',
            mutual: 'mutualList',
            blocked: 'blockedList',
            close_friends: 'closeFriendsList',
            pending_requests: 'pendingRequestsList',
            blockedInFollowers: 'blockedInFollowersList',
            blockedInFollowing: 'blockedInFollowingList',
            closeFriendsNotFollowing: 'closeFriendsNotFollowingList',
            stillFollowingAfterUnfollow: 'stillFollowingAfterUnfollowList',
            removed_suggestions: 'removedSuggestionsList',
            lostFollowers: 'lostFollowersList',
            newFollowers: 'newFollowersList',
        };
        this.featureLabels = {
            followers: t('feature.followers'),
            following: t('feature.following'),
            notFollowing: t('feature.notFollowing'),
            mutual: t('feature.mutual'),
            blocked: t('feature.blocked'),
            close_friends: t('feature.close_friends'),
            pending_requests: t('feature.pending_requests'),
            removed_suggestions: t('feature.removed_suggestions'),
            blockedInFollowers: t('feature.blockedInFollowers'),
            blockedInFollowing: t('feature.blockedInFollowing'),
            closeFriendsNotFollowing: t('feature.closeFriendsNotFollowing'),
            stillFollowingAfterUnfollow: t('feature.stillFollowingAfterUnfollow'),
            lostFollowers: t('feature.lostFollowers'),
            newFollowers: t('feature.newFollowers'),
        };
        // Takip tarihleri (kullanıcı adı küçük harf → zaman damgası ms) ve dışa aktarım tarihi
        this.dates = { followers: new Map(), following: new Map() };
        this.exportDate = null;
        this.history = { lostFollowers: [], newFollowers: [], previous: null };
        this.listRender = {};
        this.sortMode = 'recent';
        this.dateFormatter = new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'tr-TR', { day: 'numeric', month: 'short', year: 'numeric' });
        this.hiddenFeatures = this.loadHiddenFeatures();
        this.statsPage = 0;
        this.tabsScrollOffset = 0;
        this.followerSet = new Set();
        this.followingSet = new Set();
        this.resizeTimer = null;
        this.featuresPanelIgnoreOutsideClick = false;
        this.dataAccuracyNoticeTabs = new Set(['followers', 'following', 'notFollowing']);

        this.initializeTheme();
        this.mountFeaturesPanelOverlay();
        this.initializeEventListeners();
        this.renderFeaturesPanel();
    }

    mountFeaturesPanelOverlay() {
        const overlay = document.getElementById('featuresPanelOverlay');
        if (overlay && overlay.parentElement !== document.documentElement) {
            document.documentElement.appendChild(overlay);
        }
    }

    loadHiddenFeatures() {
        try {
            const saved = JSON.parse(localStorage.getItem('instagramHiddenFeatures') || '[]');
            return new Set(Array.isArray(saved) ? saved : []);
        } catch {
            return new Set();
        }
    }

    saveHiddenFeatures() {
        localStorage.setItem(
            'instagramHiddenFeatures',
            JSON.stringify([...this.hiddenFeatures])
        );
    }

    isFeatureEnabled(featureId) {
        return !this.hiddenFeatures.has(featureId);
    }

    getStatsPageSize() {
        if (window.innerWidth >= 768) {
            return 4;
        }
        return 2;
    }

    getVisibleStatCards() {
        return [...document.querySelectorAll('#statsTrack .stat-card')].filter((card) => (
            card.dataset.available === 'true' && this.isFeatureEnabled(card.dataset.feature)
        ));
    }

    getVisibleTabButtons() {
        return [...document.querySelectorAll('#tabsTrack .tab-btn')].filter((button) => (
            button.dataset.available === 'true' && this.isFeatureEnabled(button.dataset.feature)
        ));
    }

    getActiveTabIndex(visibleTabs = this.getVisibleTabButtons()) {
        const activeTab = document.querySelector('#tabsTrack .tab-btn.active');
        const activeIndex = visibleTabs.indexOf(activeTab);
        return activeIndex === -1 ? 0 : activeIndex;
    }

    ensureActiveTabInView(viewport, track) {
        const activeTab = document.querySelector('#tabsTrack .tab-btn.active:not(.is-hidden)');
        if (!activeTab || !viewport || !track) {
            return;
        }

        const maxOffset = Math.max(0, track.scrollWidth - viewport.clientWidth);
        const padding = 12;
        const tabLeft = activeTab.offsetLeft;
        const tabRight = tabLeft + activeTab.offsetWidth;

        if (tabLeft < this.tabsScrollOffset + padding) {
            this.tabsScrollOffset = Math.max(0, tabLeft - padding);
        } else if (tabRight > this.tabsScrollOffset + viewport.clientWidth - padding) {
            this.tabsScrollOffset = Math.min(maxOffset, tabRight - viewport.clientWidth + padding);
        }

        this.tabsScrollOffset = Math.min(Math.max(this.tabsScrollOffset, 0), maxOffset);
    }

    switchTabByOffset(delta) {
        const visibleTabs = this.getVisibleTabButtons();
        if (visibleTabs.length === 0) {
            return;
        }

        const nextIndex = this.getActiveTabIndex(visibleTabs) + delta;
        if (nextIndex < 0 || nextIndex >= visibleTabs.length) {
            return;
        }

        this.switchTab(visibleTabs[nextIndex].dataset.tab);
    }

    renderFeaturesPanel() {
        const panel = document.getElementById('featuresPanel');
        if (!panel) {
            return;
        }

        const items = Object.entries(this.featureLabels)
            .filter(([id]) => {
                const stat = document.querySelector(`.stat-card[data-feature="${id}"]`);
                const tab = document.querySelector(`.tab-btn[data-feature="${id}"]`);
                return (stat && stat.dataset.available === 'true')
                    || (tab && tab.dataset.available === 'true');
            })
            .map(([id, label]) => {
                const checked = this.isFeatureEnabled(id);

                return `
                    <label>
                        <input type="checkbox" data-feature-toggle="${id}" ${checked ? 'checked' : ''}>
                        <span>${label}</span>
                    </label>
                `;
            }).join('');

        panel.innerHTML = `
            <div class="features-panel-header">
                <h4>${t('features.title')}</h4>
                <p class="features-panel-note">${t('features.note')}</p>
            </div>
            <div class="features-panel-list">
                ${items || `<p class="features-panel-empty">${t('features.empty')}</p>`}
            </div>
        `;

        panel.querySelectorAll('[data-feature-toggle]').forEach((input) => {
            input.addEventListener('change', (event) => {
                const featureId = event.target.dataset.featureToggle;
                if (event.target.checked) {
                    this.hiddenFeatures.delete(featureId);
                } else {
                    this.hiddenFeatures.add(featureId);
                }
                this.saveHiddenFeatures();
                this.refreshCarousels();
                this.ensureActiveTabVisible();
            });
        });
    }

    isFeaturesPanelOpen() {
        const overlay = document.getElementById('featuresPanelOverlay');
        return overlay ? !overlay.hidden : false;
    }

    setFeaturesPanelOpen(isOpen) {
        const overlay = document.getElementById('featuresPanelOverlay');
        const button = document.getElementById('toggleFeaturesBtn');
        if (!overlay) {
            return;
        }

        overlay.dataset.theme = document.body.dataset.theme || 'dark';
        overlay.hidden = !isOpen;
        overlay.setAttribute('aria-hidden', isOpen ? 'false' : 'true');
        if (button) {
            button.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
        }
        document.body.classList.toggle('features-panel-open', isOpen);
    }

    toggleFeaturesPanel() {
        const overlay = document.getElementById('featuresPanelOverlay');
        if (!overlay) {
            return;
        }

        if (this.isFeaturesPanelOpen()) {
            this.closeFeaturesPanel();
            return;
        }

        this.featuresPanelIgnoreOutsideClick = true;
        this.renderFeaturesPanel();
        this.setFeaturesPanelOpen(true);
        requestAnimationFrame(() => {
            this.featuresPanelIgnoreOutsideClick = false;
        });
    }

    closeFeaturesPanel() {
        if (!this.isFeaturesPanelOpen()) {
            return;
        }
        this.setFeaturesPanelOpen(false);
    }

    refreshStatsCarousel() {
        const track = document.getElementById('statsTrack');
        const viewport = document.querySelector('.stats-carousel-viewport');
        const leftBtn = document.querySelector('.stats-arrow-left');
        const rightBtn = document.querySelector('.stats-arrow-right');
        const dotsContainer = document.getElementById('statsDots');

        if (!track || !viewport) {
            return;
        }

        document.querySelectorAll('#statsTrack .stat-card').forEach((card) => {
            const visible = card.dataset.available === 'true' && this.isFeatureEnabled(card.dataset.feature);
            card.classList.toggle('is-hidden', !visible);
            card.classList.toggle('feature-hidden', !this.isFeatureEnabled(card.dataset.feature));
        });

        const visibleCards = this.getVisibleStatCards();
        const perPage = this.getStatsPageSize();
        const viewportWidth = viewport.clientWidth;

        if (viewportWidth <= 0 || visibleCards.length === 0) {
            return;
        }

        const gap = parseFloat(getComputedStyle(track).gap) || 24;
        const cardWidth = Math.floor((viewportWidth - gap * (perPage - 1)) / perPage);
        const totalPages = Math.max(1, Math.ceil(visibleCards.length / perPage));
        const hasOverflow = visibleCards.length > perPage;

        if (this.statsPage >= totalPages) {
            this.statsPage = totalPages - 1;
        }
        if (this.statsPage < 0) {
            this.statsPage = 0;
        }

        visibleCards.forEach((card) => {
            card.style.width = `${cardWidth}px`;
            card.style.flex = '0 0 auto';
        });

        track.classList.toggle('is-scrollable', hasOverflow);
        viewport.classList.toggle('has-overflow', hasOverflow);

        if (!hasOverflow) {
            track.style.transform = 'translateX(0)';
            this.statsPage = 0;
        } else {
            const step = perPage * (cardWidth + gap);
            const maxOffset = Math.max(0, visibleCards.length * (cardWidth + gap) - gap - viewportWidth);
            track.style.transform = `translateX(-${Math.min(this.statsPage * step, maxOffset)}px)`;
        }

        if (leftBtn) {
            leftBtn.disabled = !hasOverflow || this.statsPage <= 0;
        }
        if (rightBtn) {
            rightBtn.disabled = !hasOverflow || this.statsPage >= totalPages - 1;
        }

        if (dotsContainer) {
            dotsContainer.innerHTML = '';
            if (hasOverflow && totalPages > 1) {
                for (let page = 0; page < totalPages; page += 1) {
                    const dot = document.createElement('button');
                    dot.type = 'button';
                    dot.className = `carousel-dot${page === this.statsPage ? ' active' : ''}`;
                    dot.setAttribute('aria-label', t('stats.page', { page: formatNumber(page + 1) }));
                    dot.addEventListener('click', () => {
                        this.statsPage = page;
                        this.refreshStatsCarousel();
                    });
                    dotsContainer.appendChild(dot);
                }
            }
        }
    }

    refreshTabsCarousel() {
        const track = document.getElementById('tabsTrack');
        const viewport = document.querySelector('.tabs-viewport');
        const leftBtn = document.querySelector('.tabs-arrow-left');
        const rightBtn = document.querySelector('.tabs-arrow-right');
        const dotsContainer = document.getElementById('tabsDots');

        if (!track || !viewport) {
            return;
        }

        document.querySelectorAll('#tabsTrack .tab-btn').forEach((button) => {
            const visible = button.dataset.available === 'true' && this.isFeatureEnabled(button.dataset.feature);
            button.classList.toggle('is-hidden', !visible);
            button.classList.toggle('feature-hidden', !this.isFeatureEnabled(button.dataset.feature));
        });

        const visibleTabs = this.getVisibleTabButtons();
        const viewportWidth = viewport.clientWidth;
        const activeIndex = this.getActiveTabIndex(visibleTabs);

        if (viewportWidth <= 0 || visibleTabs.length === 0) {
            return;
        }

        const contentWidth = track.scrollWidth;
        const hasOverflow = contentWidth > viewportWidth + 1;
        const maxOffset = Math.max(0, contentWidth - viewportWidth);

        track.classList.toggle('is-scrollable', hasOverflow);
        viewport.classList.toggle('has-overflow', hasOverflow);

        this.ensureActiveTabInView(viewport, track);

        if (!hasOverflow) {
            track.style.transform = 'translateX(0)';
            this.tabsScrollOffset = 0;
        } else {
            track.style.transform = `translateX(-${this.tabsScrollOffset}px)`;
        }

        if (leftBtn) {
            leftBtn.disabled = activeIndex <= 0;
        }
        if (rightBtn) {
            rightBtn.disabled = activeIndex >= visibleTabs.length - 1;
        }

        if (dotsContainer) {
            dotsContainer.innerHTML = '';
            if (visibleTabs.length > 1) {
                visibleTabs.forEach((tab, index) => {
                    const dot = document.createElement('button');
                    dot.type = 'button';
                    dot.className = `carousel-dot${index === activeIndex ? ' active' : ''}`;
                    dot.setAttribute('aria-label', t('tabs.dot', { tab: tab.textContent.trim() }));
                    dot.addEventListener('click', () => {
                        this.switchTab(tab.dataset.tab);
                        this.refreshTabsCarousel();
                    });
                    dotsContainer.appendChild(dot);
                });
            }
        }
    }

    refreshCarousels() {
        this.refreshStatsCarousel();
        this.refreshTabsCarousel();

        const panel = document.getElementById('featuresPanel');
        if (panel && this.isFeaturesPanelOpen()) {
            this.renderFeaturesPanel();
        }
    }

    ensureActiveTabVisible() {
        const activeTab = document.querySelector('.tab-btn.active');
        if (activeTab && (activeTab.classList.contains('is-hidden') || activeTab.dataset.available !== 'true')) {
            const firstVisible = this.getVisibleTabButtons()[0];
            if (firstVisible) {
                this.switchTab(firstVisible.dataset.tab);
            }
        }
    }

    // Trackpad (yatay tekerlek) ve dokunmatik kaydırma: istatistikler sayfa sayfa, sekmeler serbest kayar.
    initializeCarouselScrolling() {
        const statsViewport = document.querySelector('#statsTrack')?.parentElement;
        const tabsViewport = document.querySelector('.tabs-viewport');
        const tabsTrack = document.getElementById('tabsTrack');
        // Kaydırma yalnız kartların değil, tüm kutunun (oklar, noktalar, boşluklar) üstünde çalışır
        const statsArea = document.querySelector('.stats-carousel');
        const statsDots = document.getElementById('statsDots');
        const tabsArea = document.querySelector('.tabs-carousel');
        const tabsDots = document.getElementById('tabsDots');

        const pageStats = (direction) => {
            const before = this.statsPage;
            this.statsPage += direction;
            this.refreshStatsCarousel();
            return this.statsPage !== before;
        };
        const scrollTabs = (delta) => {
            const maxOffset = Math.max(0, tabsTrack.scrollWidth - tabsViewport.clientWidth);
            this.tabsScrollOffset = Math.min(maxOffset, Math.max(0, (this.tabsScrollOffset || 0) + delta));
            tabsTrack.style.transform = `translateX(-${this.tabsScrollOffset}px)`;
        };

        // Yatay tekerlek değeri: trackpad'in çapraz hareketleri ve Shift + fare tekerleği de sayılır
        const horizontalDelta = (event) => {
            const unit = event.deltaMode === 1 ? 16 : 1;
            if (event.shiftKey && Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
                return event.deltaY * unit;
            }
            if (Math.abs(event.deltaX) > 0 && Math.abs(event.deltaX) >= Math.abs(event.deltaY) * 0.6) {
                return event.deltaX * unit;
            }
            return 0;
        };
        const listenWheel = (elements, handler) => {
            elements.filter(Boolean).forEach((element) => {
                element.addEventListener('wheel', (event) => {
                    const delta = horizontalDelta(event);
                    if (delta === 0) {
                        return;
                    }
                    event.preventDefault();
                    handler(delta);
                }, { passive: false });
            });
        };

        if (statsViewport) {
            // Bir trackpad hareketi = bir sayfa: momentum olayları sürdükçe kilit açılmaz
            let accumulated = 0;
            let locked = false;
            let quietTimer = null;
            listenWheel([statsArea, statsViewport, statsDots], (delta) => {
                clearTimeout(quietTimer);
                quietTimer = setTimeout(() => { locked = false; accumulated = 0; }, 180);
                if (locked) {
                    return;
                }
                accumulated += delta;
                if (Math.abs(accumulated) > 40) {
                    pageStats(accumulated > 0 ? 1 : -1);
                    accumulated = 0;
                    locked = true;
                }
            });
            this.addSwipe(statsViewport, (dx) => pageStats(dx < 0 ? 1 : -1));
            this.addMouseDrag(statsViewport, (dx) => pageStats(dx < 0 ? 1 : -1));
        }

        if (tabsViewport && tabsTrack) {
            listenWheel([tabsArea, tabsViewport, tabsDots], scrollTabs);
            this.addSwipe(tabsViewport, null, (dx) => scrollTabs(-dx));
            this.addMouseDrag(tabsViewport, null, (dx) => scrollTabs(-dx));
        }
    }

    // Fare ile tıklayıp sürükleme (masaüstü): sürüklemeden sonraki tık yutulur
    addMouseDrag(element, onSwipe, onDrag) {
        let startX = null;
        let lastX = null;
        let dragging = false;
        element.addEventListener('pointerdown', (event) => {
            if (event.pointerType !== 'mouse' || event.button !== 0) {
                return;
            }
            startX = lastX = event.clientX;
            dragging = false;
        });
        window.addEventListener('pointermove', (event) => {
            if (startX === null) {
                return;
            }
            if (!dragging && Math.abs(event.clientX - startX) > 6) {
                dragging = true;
                element.classList.add('is-dragging');
            }
            if (dragging) {
                if (onDrag) {
                    onDrag(event.clientX - lastX);
                }
                lastX = event.clientX;
            }
        });
        const finish = () => {
            if (startX === null) {
                return;
            }
            if (dragging && onSwipe && Math.abs(lastX - startX) > 40) {
                onSwipe(lastX - startX);
            }
            if (dragging) {
                const swallow = (event) => event.stopPropagation();
                element.addEventListener('click', swallow, true);
                setTimeout(() => element.removeEventListener('click', swallow, true), 60);
            }
            element.classList.remove('is-dragging');
            startX = null;
            dragging = false;
        };
        window.addEventListener('pointerup', finish);
        window.addEventListener('pointercancel', finish);
    }

    addSwipe(element, onSwipe, onDrag) {
        let startX = null;
        let startY = null;
        let lastX = null;
        let horizontal = false;
        element.addEventListener('touchstart', (event) => {
            startX = lastX = event.touches[0].clientX;
            startY = event.touches[0].clientY;
            horizontal = false;
        }, { passive: true });
        element.addEventListener('touchmove', (event) => {
            if (startX === null) return;
            const x = event.touches[0].clientX;
            const y = event.touches[0].clientY;
            if (!horizontal && Math.abs(x - startX) > 8 && Math.abs(x - startX) > Math.abs(y - startY)) {
                horizontal = true;
            }
            if (horizontal && onDrag) {
                onDrag(x - lastX);
            }
            lastX = x;
        }, { passive: true });
        element.addEventListener('touchend', () => {
            if (startX !== null && horizontal && onSwipe && Math.abs(lastX - startX) > 40) {
                onSwipe(lastX - startX);
            }
            startX = null;
        });
    }

    initializeCarousels() {
        const statsLeft = document.querySelector('.stats-arrow-left');
        const statsRight = document.querySelector('.stats-arrow-right');
        const tabsLeft = document.querySelector('.tabs-arrow-left');
        const tabsRight = document.querySelector('.tabs-arrow-right');
        const featuresBtn = document.getElementById('toggleFeaturesBtn');

        if (statsLeft) {
            statsLeft.addEventListener('click', () => {
                this.statsPage -= 1;
                this.refreshStatsCarousel();
            });
        }

        if (statsRight) {
            statsRight.addEventListener('click', () => {
                this.statsPage += 1;
                this.refreshStatsCarousel();
            });
        }

        if (tabsLeft) {
            tabsLeft.addEventListener('click', () => {
                this.switchTabByOffset(-1);
            });
        }

        this.initializeCarouselScrolling();

        if (tabsRight) {
            tabsRight.addEventListener('click', () => {
                this.switchTabByOffset(1);
            });
        }

        if (featuresBtn) {
            featuresBtn.addEventListener('click', (event) => {
                event.preventDefault();
                event.stopPropagation();
                this.toggleFeaturesPanel();
            });
        }

        const featuresBackdrop = document.getElementById('featuresPanelBackdrop');
        if (featuresBackdrop) {
            featuresBackdrop.addEventListener('click', () => {
                this.closeFeaturesPanel();
            });
        }

        const featuresPanel = document.getElementById('featuresPanel');
        if (featuresPanel) {
            featuresPanel.addEventListener('click', (event) => {
                event.stopPropagation();
            });
            featuresPanel.addEventListener('wheel', (event) => {
                event.stopPropagation();
            }, { passive: true });
        }

        document.addEventListener('click', (event) => {
            if (this.featuresPanelIgnoreOutsideClick || !this.isFeaturesPanelOpen()) {
                return;
            }

            const panel = document.getElementById('featuresPanel');
            const button = document.getElementById('toggleFeaturesBtn');
            const backdrop = document.getElementById('featuresPanelBackdrop');
            if (!panel || !button) {
                return;
            }

            if (
                !panel.contains(event.target)
                && !button.contains(event.target)
                && !backdrop?.contains(event.target)
            ) {
                this.closeFeaturesPanel();
            }
        });

        document.addEventListener('keydown', (event) => {
            if (event.key === 'Escape') {
                if (this.isFeaturesPanelOpen()) {
                    event.preventDefault();
                    this.closeFeaturesPanel();
                    return;
                }
                const howto = document.getElementById('howto');
                if (howto && !howto.hidden) {
                    this.toggleHowTo(false);
                    return;
                }
                const searchInput = document.getElementById('searchInput');
                if (searchInput && searchInput.value) {
                    searchInput.value = '';
                    searchInput.dispatchEvent(new Event('input'));
                }
                return;
            }

            const resultsSection = document.getElementById('resultsSection');
            if (!resultsSection || resultsSection.style.display === 'none') {
                return;
            }

            const activeTag = document.activeElement?.tagName;
            if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') {
                return;
            }

            if (event.key === 'ArrowLeft') {
                event.preventDefault();
                this.switchTabByOffset(-1);
            }

            if (event.key === 'ArrowRight') {
                event.preventDefault();
                this.switchTabByOffset(1);
            }
        });

        window.addEventListener('resize', () => {
            if (document.getElementById('resultsSection')?.style.display === 'none') {
                return;
            }

            clearTimeout(this.resizeTimer);
            this.resizeTimer = setTimeout(() => {
                this.refreshCarousels();
            }, 150);
        });
    }

    initializeTheme() {
        // Kayıtlı seçim yoksa sistem temasını izle
        let stored = null;
        try { stored = localStorage.getItem('theme'); } catch (e) {}
        const systemTheme = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
        const savedTheme = stored || systemTheme;
        window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
            let s = null;
            try { s = localStorage.getItem('theme'); } catch (err) {}
            if (s) return;
            const t = e.matches ? 'dark' : 'light';
            document.documentElement.setAttribute('data-theme', t);
            document.body.setAttribute('data-theme', t);
            this.updateThemeIcon(t);
        });
        document.documentElement.setAttribute('data-theme', savedTheme);
        document.body.setAttribute('data-theme', savedTheme);
        this.updateThemeIcon(savedTheme);
    }

    toggleTheme() {
        const currentTheme = document.documentElement.getAttribute('data-theme');
        const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
        
        document.documentElement.setAttribute('data-theme', newTheme);
        document.body.setAttribute('data-theme', newTheme);
        
        // Modal açıksa onun da temasını güncelle
        const modal = document.getElementById('infoModal');
        if (modal && modal.style.display === 'flex') {
            modal.setAttribute('data-theme', newTheme);
        }
        
        localStorage.setItem('theme', newTheme);
        this.updateThemeIcon(newTheme);
    }

    updateThemeIcon(theme) {
        const themeButtons = document.querySelectorAll('.theme-toggle');
        themeButtons.forEach(button => {
            const sunIcon = button.querySelector('.sun-icon');
            const moonIcon = button.querySelector('.moon-icon');
            
            if (theme === 'dark') {
                if (sunIcon) sunIcon.style.display = 'none';
                if (moonIcon) moonIcon.style.display = 'block';
            } else {
                if (sunIcon) sunIcon.style.display = 'block';
                if (moonIcon) moonIcon.style.display = 'none';
            }
        });
    }

    initializeEventListeners() {
        // Theme toggle listeners for all theme buttons
        document.querySelectorAll('.theme-toggle').forEach(button => {
            button.addEventListener('click', () => {
                this.toggleTheme();
            });
        });

        // "Nasıl başlarım" paneli: menüdeki bilgi düğmesi ve yükleme alanındaki bağlantı aynı paneli açar
        document.querySelectorAll('[data-info-btn]').forEach((button) => {
            button.addEventListener('click', () => this.toggleHowTo(true));
        });

        document.querySelectorAll('[data-howto-toggle]').forEach((button) => {
            button.addEventListener('click', () => this.toggleHowTo());
        });
        document.querySelectorAll('[data-howto-close]').forEach((button) => {
            button.addEventListener('click', () => this.toggleHowTo(false));
        });

        // Tek alan: ZIP, HTML dosyaları
        document.getElementById('anyFile').addEventListener('change', (e) => {
            this.processAnyFiles(Array.from(e.target.files || []));
            e.target.value = '';
        });

        document.getElementById('sortSelect').addEventListener('change', (e) => {
            this.sortMode = e.target.value;
            this.rerenderLists();
            this.saveView();
        });

        document.querySelectorAll('[data-export]').forEach((button) => {
            button.addEventListener('click', () => this.exportActiveList(button.dataset.export));
        });

        document.getElementById('clearHistoryBtn').addEventListener('click', () => {
            this.clearHistory();
        });

        // File input listeners
        document.getElementById('followersFile').addEventListener('change', (e) => {
            this.handleFileUpload(e, 'followers');
        });

        document.getElementById('followingFile').addEventListener('change', (e) => {
            this.handleFileUpload(e, 'following');
        });

        const folderInput = document.getElementById('folderFile');
        if (folderInput) {
            folderInput.addEventListener('change', (e) => {
                this.handleFolderUpload(e);
            });
        }

        // Button listeners
        document.getElementById('analyzeBtn').addEventListener('click', () => {
            this.analyzeData();
        });

        document.getElementById('clearResultsBtn')?.addEventListener('click', () => {
            if (window.confirm(t('results.clearConfirm'))) {
                this.clearAll();
            }
        });
        document.getElementById('clearBtn').addEventListener('click', () => {
            this.clearAll();
        });

        // Tab listeners
        document.querySelectorAll('.tab-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                this.switchTab(e.currentTarget.dataset.tab);
            });
        });

        // Search functionality
        document.getElementById('searchInput').addEventListener('input', (e) => {
            this.filterUsers(e.target.value);
        });

        // Drag and drop functionality
        this.initializeDragAndDrop();

        // Scroll to top functionality
        this.initializeScrollToTop();

        // Back button functionality
        this.initializeBackButton();
        this.initializeCarousels();
    }

    initializeScrollToTop() {
        const scrollToTopBtn = document.getElementById('scrollToTop');
        
        scrollToTopBtn.addEventListener('click', () => {
            window.scrollTo({
                top: 0,
                behavior: 'smooth'
            });
        });
        
        window.addEventListener('scroll', () => {
            if (window.scrollY > 300) {
                scrollToTopBtn.style.display = 'block';
            } else {
                scrollToTopBtn.style.display = 'none';
            }
        });
    }

    initializeBackButton() {
        const backBtn = document.getElementById('backBtn');
        
        backBtn.addEventListener('click', () => {
            if (window.history.length > 1) {
                window.history.back();
            } else {
                window.location.href = 'index.html';
            }
        });

        // Show/hide back button based on page state
        this.updateBackButtonVisibility();
        
        // Listen for navigation changes
        window.addEventListener('popstate', () => {
            this.updateBackButtonVisibility();
        });
    }

    updateBackButtonVisibility() {
        const backBtn = document.getElementById('backBtn');
        const resultsSection = document.getElementById('resultsSection');
        
        // Show back button if results are visible or if there's history
        if (resultsSection && resultsSection.style.display !== 'none' && 
            getComputedStyle(resultsSection).display !== 'none') {
            backBtn.style.display = 'inline-flex';
        } else if (window.history.length > 1) {
            backBtn.style.display = 'inline-flex';
        } else {
            backBtn.style.display = 'none';
        }
    }

    initializeDragAndDrop() {
        const uploadCards = document.querySelectorAll('.upload-card[data-upload-type]');

        uploadCards.forEach((card) => {
            const type = card.dataset.uploadType;

            card.addEventListener('dragover', (e) => {
                e.preventDefault();
                card.classList.add('drag-over');
            });

            card.addEventListener('dragleave', () => {
                card.classList.remove('drag-over');
            });

            card.addEventListener('drop', (e) => {
                e.preventDefault();
                card.classList.remove('drag-over');

                const files = e.dataTransfer.files;
                if (files.length === 0) {
                    return;
                }

                if (type === 'any' || type === 'folder') {
                    this.processAnyFiles(Array.from(files));
                    return;
                }

                const fileInput = document.getElementById(`${type}File`);
                fileInput.files = files;
                this.handleFileUpload({ target: fileInput }, type);
            });
        });
    }

    isZipFile(file) {
        const name = file.name.toLowerCase();
        return name.endsWith('.zip') || file.type === 'application/zip' || file.type === 'application/x-zip-compressed';
    }

    // ZIP içinden yalnız bağlantı (takipçi/takip) HTML dosyalarını al
    isConnectionEntry(path) {
        const lower = path.toLowerCase();
        const base = lower.split('/').pop();
        if (lower.startsWith('__macosx/') || base.startsWith('._')) {
            return false;
        }
        return base.endsWith('.html') && (lower.includes('followers_and_following/') || /^followers(_\d+)?\.html$/.test(base) || base === 'following.html');
    }

    async processAnyFiles(files) {
        if (files.length === 0) {
            return;
        }
        if (!files.some((file) => this.isZipFile(file))) {
            this.updateFileStatus('folderStatus', t('drop.onlyZip'), 'error');
            this.checkAnalyzeButton();
            return;
        }
        const sources = [];
        let sawJson = false;

        this.updateFileStatus('folderStatus', t('drop.reading'), '');
        for (const file of files) {
            try {
                if (this.isZipFile(file)) {
                    const names = await instagramZip.listNames(file);
                    sawJson = sawJson || names.some((name) => /followers_and_following\/.*\.json$/i.test(name));
                    const entries = await instagramZip.extract(file, (name) => this.isConnectionEntry(name));
                    entries.forEach((entry) => sources.push({ name: entry.name.split('/').pop(), text: entry.text }));
                }
            } catch (error) {
                console.error('Upload error:', error);
                this.updateFileStatus('folderStatus', t('drop.zipError'), 'error');
                this.checkAnalyzeButton();
                return;
            }
        }

        if (sources.length === 0) {
            this.updateFileStatus('folderStatus', sawJson ? t('drop.jsonFormat') : t('drop.noConnections'), 'error');
            this.checkAnalyzeButton();
            return;
        }

        await this.processSources(sources, true);
        if (this.followers.length > 0 && this.following.length > 0) {
            this.analyzeData();
        }
    }

    isHtmlFile(file) {
        return file.name.toLowerCase().endsWith('.html') || file.type === 'text/html';
    }

    normalizeUsername(raw) {
        if (!raw) {
            return null;
        }

        const username = raw.trim().replace(/^@+/, '');
        const reserved = new Set([
            'p', 'reel', 'reels', 'stories', 'explore', 'accounts',
            'about', 'legal', 'direct', 'nametag', '_u',
        ]);

        if (!username || reserved.has(username.toLowerCase())) {
            return null;
        }

        if (!/^[a-zA-Z0-9._]{1,30}$/.test(username)) {
            return null;
        }

        return username;
    }

    usernameFromHref(href) {
        const match = href.match(/instagram\.com\/(?:_u\/)?([^/?#]+)/i);
        if (!match) {
            return null;
        }
        return this.normalizeUsername(match[1]);
    }

    buildUsernameSet(usernames) {
        const set = new Set();
        usernames.forEach((name) => {
            const normalized = this.normalizeUsername(name);
            if (normalized) {
                set.add(normalized.toLowerCase());
            }
        });
        return set;
    }

    isUsernameInList(username, list) {
        const normalized = this.normalizeUsername(username);
        if (!normalized) {
            return false;
        }

        const key = normalized.toLowerCase();
        if (list === this.followers && this.followerSet.size > 0) {
            return this.followerSet.has(key);
        }
        if (list === this.following && this.followingSet.size > 0) {
            return this.followingSet.has(key);
        }

        return this.buildUsernameSet(list).has(key);
    }

    resetConnectionData() {
        this.followers = [];
        this.following = [];
        this.dates = { followers: new Map(), following: new Map() };
        this.exportDate = null;
        this.connections = {
            blocked: [],
            close_friends: [],
            removed_suggestions: [],
            pending_requests: [],
            recent_requests: [],
            recently_unfollowed: [],
            hide_story: [],
        };
    }

    detectConnectionType(filename, doc) {
        const basename = filename.toLowerCase();

        if (basename.startsWith('followers') && basename.endsWith('.html')) {
            return 'followers';
        }

        const filenameMap = {
            'following.html': 'following',
            'blocked_profiles.html': 'blocked',
            'close_friends.html': 'close_friends',
            'removed_suggestions.html': 'removed_suggestions',
            'pending_follow_requests.html': 'pending_requests',
            'recent_follow_requests.html': 'recent_requests',
            'recently_unfollowed_profiles.html': 'recently_unfollowed',
            'hide_story_from.html': 'hide_story',
        };

        if (filenameMap[basename]) {
            return filenameMap[basename];
        }

        const title = doc.querySelector('title')?.textContent?.trim().toLowerCase() || '';
        const titleMap = [
            ['takipçiler', 'followers'],
            ['followers', 'followers'],
            ['takip edilenler', 'following'],
            ['following', 'following'],
            ['engellenen profiller', 'blocked'],
            ['blocked profiles', 'blocked'],
            ['yakın arkadaşlar', 'close_friends'],
            ['close friends', 'close_friends'],
            ['kaldırılan öneriler', 'removed_suggestions'],
            ['removed suggestions', 'removed_suggestions'],
            ['bekleyen takip istekleri', 'pending_requests'],
            ['pending follow requests', 'pending_requests'],
            ['yakınlardaki takip istekleri', 'recent_requests'],
            ['recent follow requests', 'recent_requests'],
            ['yakınlarda takibi bıraktığın', 'recently_unfollowed'],
            ['recently unfollowed profiles', 'recently_unfollowed'],
            ['hikayeyi gizle', 'hide_story'],
            ['hide story from', 'hide_story'],
        ];

        for (const [needle, connectionType] of titleMap) {
            if (title.includes(needle)) {
                return connectionType;
            }
        }

        return 'unknown';
    }

    dedupeUsernames(usernames) {
        const seen = new Set();
        const result = [];

        usernames.forEach((username) => {
            const normalized = this.normalizeUsername(username);
            if (!normalized) {
                return;
            }

            const key = normalized.toLowerCase();
            if (!seen.has(key)) {
                seen.add(key);
                result.push(normalized);
            }
        });

        return result;
    }

    extractFromLinks(doc) {
        const usernames = [];

        doc.querySelectorAll('a[href*="instagram.com"]').forEach((link) => {
            const hrefUsername = this.usernameFromHref(link.href);
            const textUsername = this.normalizeUsername(link.textContent.trim());

            if (hrefUsername) {
                usernames.push(hrefUsername);
            } else if (textUsername) {
                usernames.push(textUsername);
            }
        });

        return usernames;
    }

    extractFromH2(doc) {
        const usernames = [];

        doc.querySelectorAll('h2').forEach((heading) => {
            if (!Array.from(heading.classList).some((cls) => cls.includes('_a6-i'))) {
                return;
            }

            const username = this.normalizeUsername(heading.textContent.trim());
            if (username) {
                usernames.push(username);
            }
        });

        return usernames;
    }

    extractFromTables(doc) {
        const usernames = [];
        const labels = new Set(['Kullanıcı adı', 'Username']);

        doc.querySelectorAll('tr').forEach((row) => {
            const cells = row.querySelectorAll('td');
            if (cells.length < 2) {
                return;
            }

            const label = cells[0].textContent.trim();
            if (!labels.has(label)) {
                return;
            }

            const username = this.normalizeUsername(cells[1].textContent.trim());
            if (username) {
                usernames.push(username);
            }
        });

        return usernames;
    }

    parseHTMLContent(htmlContent, filename = '') {
        const parser = new DOMParser();
        const doc = parser.parseFromString(htmlContent, 'text/html');
        const collected = [
            ...this.extractFromLinks(doc),
            ...this.extractFromH2(doc),
            ...this.extractFromTables(doc),
        ];

        const exportTime = doc.querySelector('header time[datetime], time[datetime]')?.getAttribute('datetime');
        const exportDate = exportTime && !Number.isNaN(Date.parse(exportTime)) ? Date.parse(exportTime) : null;

        return {
            usernames: this.dedupeUsernames(collected),
            connectionType: this.detectConnectionType(filename, doc),
            dates: this.extractDates(doc),
            exportDate,
        };
    }

    // Instagram dışa aktarımı her kaydın altına tarih yazar: "Kas 11, 2026 2:46 pm" (ay adı hesap dilinde).
    parseExportDate(text) {
        const match = text.trim().match(/^(\S+)\s+(\d{1,2}),\s+(\d{4})(?:\s+(\d{1,2}):(\d{2})\s*([ap]\.?m\.?|öö|ös)?)?$/i);
        if (!match) {
            return null;
        }
        const months = {
            jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
            oca: 0, şub: 1, nis: 3, haz: 5, tem: 6, ağu: 7, eyl: 8, eki: 9, kas: 10, ara: 11,
        };
        const month = months[match[1].slice(0, 3).toLocaleLowerCase('tr')];
        if (month === undefined) {
            return null;
        }
        let hour = Number(match[4] || 0);
        const meridiem = (match[6] || '').toLowerCase().replaceAll('.', '');
        if ((meridiem === 'pm' || meridiem === 'ös') && hour < 12) hour += 12;
        if ((meridiem === 'am' || meridiem === 'öö') && hour === 12) hour = 0;
        const value = new Date(Number(match[3]), month, Number(match[2]), hour, Number(match[5] || 0)).getTime();
        return Number.isNaN(value) ? null : value;
    }

    extractDates(doc) {
        const dates = new Map();
        doc.querySelectorAll('.uiBoxWhite, ._a6-g').forEach((box) => {
            const link = box.querySelector('a[href*="instagram.com"]');
            const heading = box.querySelector('h2');
            const username = (link && this.usernameFromHref(link.href)) || (heading && this.normalizeUsername(heading.textContent.trim()));
            if (!username || dates.has(username.toLowerCase())) {
                return;
            }
            for (const div of box.querySelectorAll('div')) {
                if (div.children.length === 0) {
                    const value = this.parseExportDate(div.textContent);
                    if (value) {
                        dates.set(username.toLowerCase(), value);
                        break;
                    }
                }
            }
        });
        return dates;
    }

    mergeUsernames(existing, incoming) {
        return this.dedupeUsernames([...existing, ...incoming]);
    }

    assignConnectionData(connectionType, usernames, mode = 'replace', dates = null) {
        if (dates && this.dates[connectionType]) {
            if (mode !== 'merge') {
                this.dates[connectionType] = new Map();
            }
            dates.forEach((value, key) => this.dates[connectionType].set(key, value));
        }

        if (connectionType === 'followers') {
            this.followers = mode === 'merge'
                ? this.mergeUsernames(this.followers, usernames)
                : usernames;
            return;
        }

        if (connectionType === 'following') {
            this.following = mode === 'merge'
                ? this.mergeUsernames(this.following, usernames)
                : usernames;
            return;
        }

        if (Object.prototype.hasOwnProperty.call(this.connections, connectionType)) {
            this.connections[connectionType] = mode === 'merge'
                ? this.mergeUsernames(this.connections[connectionType], usernames)
                : usernames;
        }
    }

    updateFileStatus(elementId, message, statusClass) {
        const statusElement = document.getElementById(elementId);
        if (!statusElement) {
            return;
        }

        statusElement.textContent = message;
        statusElement.className = `file-status ${statusClass}`;
    }

    async handleFileUpload(event, type) {
        const file = event.target.files[0];
        const statusElement = document.getElementById(`${type}Status`);

        if (!file) {
            if (statusElement) {
                statusElement.textContent = '';
                statusElement.className = 'file-status';
            }
            this.checkAnalyzeButton();
            return;
        }

        if (!this.isHtmlFile(file)) {
            this.updateFileStatus(`${type}Status`, t('upload.chooseHtml'), 'error');
            this.checkAnalyzeButton();
            return;
        }

        try {
            const content = await this.readFileAsText(file);
            const { usernames, connectionType, dates, exportDate } = this.parseHTMLContent(content, file.name);
            if (exportDate) {
                this.exportDate = exportDate;
            }

            if (usernames.length === 0) {
                this.updateFileStatus(`${type}Status`, t('upload.noUsernames'), 'error');
            } else {
                const resolvedType = connectionType === 'followers' || connectionType === 'following'
                    ? connectionType
                    : type;
                this.assignConnectionData(resolvedType, usernames, 'replace', dates);
                this.updateFileStatus(
                    `${type}Status`,
                    formatCount('upload.usersFound', usernames.length),
                    'success'
                );
            }
        } catch (error) {
            this.updateFileStatus(`${type}Status`, t('upload.readError'), 'error');
            console.error('File reading error:', error);
        }

        this.checkAnalyzeButton();
    }

    async handleFolderUpload(event) {
        const files = Array.from(event.target.files || []);
        await this.processUploadedFiles(files);
    }

    async processUploadedFiles(files, resetExisting = true) {
        const htmlFiles = files.filter((file) => this.isHtmlFile(file));

        if (htmlFiles.length === 0) {
            this.updateFileStatus('folderStatus', t('upload.noHtml'), 'error');
            this.checkAnalyzeButton();
            return;
        }

        const sources = [];
        for (const file of htmlFiles) {
            try {
                sources.push({ name: file.name, text: await this.readFileAsText(file) });
            } catch (error) {
                console.error('Folder file reading error:', error);
            }
        }
        await this.processSources(sources, resetExisting);
        if (this.followers.length > 0 && this.following.length > 0) {
            this.analyzeData();
        }
    }

    async processSources(sources, resetExisting = true) {
        if (resetExisting) {
            this.resetConnectionData();
        }

        const summary = {};
        let processedCount = 0;
        const mergeTypes = new Set(['followers', 'following']);

        for (const source of sources) {
            const { usernames, connectionType, dates, exportDate } = this.parseHTMLContent(source.text, source.name);

            if (usernames.length === 0 || connectionType === 'unknown') {
                continue;
            }

            const mergeMode = mergeTypes.has(connectionType) ? 'merge' : 'replace';
            this.assignConnectionData(connectionType, usernames, mergeMode, dates);
            if (exportDate) {
                this.exportDate = exportDate;
            }
            summary[connectionType] = (summary[connectionType] || 0) + usernames.length;
            processedCount += 1;
        }

        if (processedCount === 0) {
            this.updateFileStatus('folderStatus', t('upload.noData'), 'error');
        } else {
            const parts = Object.entries(summary).map(([type, count]) => {
                const label = this.connectionLabels[type] || type;
                return `${label}: ${formatNumber(count)}`;
            });
            this.updateFileStatus(
                'folderStatus',
                formatCount('upload.filesLoaded', processedCount, { summary: parts.join(', ') }),
                'success'
            );
        }

        this.checkAnalyzeButton();
    }

    readFileAsText(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => resolve(e.target.result);
            reader.onerror = (e) => reject(e);
            reader.readAsText(file, 'utf-8');
        });
    }

    checkAnalyzeButton() {
        const analyzeBtn = document.getElementById('analyzeBtn');
        const hasFollowers = this.followers.length > 0;
        const hasFollowing = this.following.length > 0;
        
        analyzeBtn.disabled = !(hasFollowers && hasFollowing);
    }

    async analyzeData(options = {}) {
        const restore = Boolean(options.restore);
        if (!restore) {
            this.showLoading(true);
            // Simulate processing time for better UX
            await this.sleep(600);
        }
        
        try {
            this.calculateAnalytics();
            this.updateStatistics();
            this.displayResults();
            if (options.activeTab) {
                this.switchTab(options.activeTab);
            }

            document.getElementById('resultsSection').style.display = 'block';
            this.updateBackButtonVisibility();

            requestAnimationFrame(() => {
                this.refreshCarousels();
                this.ensureActiveTabVisible();
            });

            if (!restore) {
                this.saveAnalysis();
                document.getElementById('resultsSection').scrollIntoView({
                    behavior: 'smooth'
                });
            }
            
        } catch (error) {
            console.error('Analysis error:', error);
            alert(t('analysis.error'));
        } finally {
            this.showLoading(false);
        }
    }

    calculateAnalytics() {
        this.followerSet = new Set(
            this.followers
                .map((name) => this.normalizeUsername(name))
                .filter(Boolean)
                .map((name) => name.toLowerCase())
        );
        this.followingSet = new Set(
            this.following
                .map((name) => this.normalizeUsername(name))
                .filter(Boolean)
                .map((name) => name.toLowerCase())
        );

        const followerSet = this.followerSet;

        this.mutualFollowers = this.intersection(this.following, this.followers);
        this.notFollowingBack = this.difference(this.following, this.followers).filter(
            (username) => !followerSet.has(username.toLowerCase())
        );

        this.crossAnalysis.blockedInFollowers = this.intersection(
            this.connections.blocked,
            this.followers
        );
        this.crossAnalysis.blockedInFollowing = this.intersection(
            this.connections.blocked,
            this.following
        );
        this.crossAnalysis.closeFriendsNotFollowing = this.difference(
            this.intersection(this.connections.close_friends, this.following),
            this.followers
        );
        this.crossAnalysis.stillFollowingAfterUnfollow = this.intersection(
            this.connections.recently_unfollowed,
            this.following
        );
        this.compareWithHistory();
    }

    // Geçmiş: yalnız bu tarayıcıda (localStorage) tutulur; sunucuya gitmez.
    loadSnapshots() {
        try {
            const list = JSON.parse(localStorage.getItem('instagramSnapshots') || '[]');
            return Array.isArray(list) ? list : [];
        } catch {
            return [];
        }
    }

    compareWithHistory() {
        const key = this.exportDate ? `export:${this.exportDate}` : `data:${this.hashList(this.followers)}`;
        const snapshots = this.loadSnapshots()
            .filter((snap) => snap && Array.isArray(snap.followers) && Number.isFinite(Number(snap.date)));
        const currentDate = this.exportDate || Date.now();
        // Önceki = bu export'tan daha eski olan en yeni kayıt (yükleme sırası önemli değil)
        let previous = snapshots
            .filter((snap) => snap.key !== key && Number(snap.date) < currentDate)
            .sort((a, b) => Number(b.date) - Number(a.date))[0] || null;
        if (previous) {
            // Başka bir hesabın export'uyla karşılaştırma yapma
            const common = previous.followers.filter((name) => this.followerSet.has(String(name).toLowerCase())).length;
            if (common < 0.3 * Math.min(previous.followers.length, this.followers.length)) {
                previous = null;
            }
        }

        if (previous) {
            const before = new Map(previous.followers.map((name) => [name.toLowerCase(), name]));
            this.history.lostFollowers = [...before.entries()]
                .filter(([lower]) => !this.followerSet.has(lower))
                .map(([, name]) => name);
            this.history.newFollowers = this.followers.filter((name) => !before.has(name.toLowerCase()));
        } else {
            this.history.lostFollowers = [];
            this.history.newFollowers = [];
        }
        this.history.previous = previous;

        const current = { key, date: this.exportDate || Date.now(), followers: this.followers };
        const next = snapshots.filter((snap) => snap.key !== key).concat(current)
            .sort((a, b) => Number(a.date) - Number(b.date)).slice(-5);
        try {
            localStorage.setItem('instagramSnapshots', JSON.stringify(next));
        } catch (error) {
            console.warn('History could not be saved:', error);
        }
    }

    hashList(list) {
        let hash = 0;
        const text = [...list].map((name) => name.toLowerCase()).sort().join('\n');
        for (let i = 0; i < text.length; i += 1) {
            hash = (hash * 31 + text.charCodeAt(i)) | 0;
        }
        return `${list.length}-${(hash >>> 0).toString(36)}`;
    }

    // Son analiz bu tarayıcıda saklanır (localStorage; çerez sunucuya gider ve 4 KB ile sınırlı).
    saveAnalysis() {
        const data = {
            version: 1,
            savedAt: Date.now(),
            followers: this.followers,
            following: this.following,
            connections: this.connections,
            dates: {
                followers: [...this.dates.followers.entries()],
                following: [...this.dates.following.entries()],
            },
            exportDate: this.exportDate,
        };
        try {
            localStorage.setItem('instagramAnalysis', JSON.stringify(data));
        } catch (error) {
            // Kota dolarsa eski analiz geri gelmesin
            localStorage.removeItem('instagramAnalysis');
            console.warn('Analysis could not be saved:', error);
        }
        this.saveView();
    }

    // Sekme ve sıralama ayrı, küçük bir anahtarda: her tıklamada tüm listeler yeniden yazılmaz
    saveView() {
        try {
            localStorage.setItem('instagramAnalysisView', JSON.stringify({
                activeTab: document.querySelector('.tab-btn.active')?.dataset.tab || null,
                sortMode: this.sortMode,
            }));
        } catch {
            // önemsiz
        }
    }

    restoreAnalysis() {
        try {
            return this.restoreAnalysisUnsafe();
        } catch (error) {
            console.warn('Saved analysis could not be restored:', error);
            localStorage.removeItem('instagramAnalysis');
            return false;
        }
    }

    restoreAnalysisUnsafe() {
        let data;
        try {
            data = JSON.parse(localStorage.getItem('instagramAnalysis') || 'null');
        } catch {
            data = null;
        }
        if (!data || data.version !== 1 || !Array.isArray(data.followers) || !Array.isArray(data.following)) {
            return false;
        }
        const clean = (list) => [...new Set(list.map((name) => (typeof name === 'string' ? this.normalizeUsername(name) : null)).filter(Boolean))];
        const followers = clean(data.followers);
        const following = clean(data.following);
        if (followers.length === 0 || following.length === 0) {
            return false;
        }
        const cleanDates = (entries) => new Map((Array.isArray(entries) ? entries : [])
            .filter((entry) => Array.isArray(entry) && typeof entry[0] === 'string' && Number.isFinite(entry[1])));
        let view = {};
        try {
            view = JSON.parse(localStorage.getItem('instagramAnalysisView') || '{}') || {};
        } catch {
            view = {};
        }

        this.followers = followers;
        this.following = following;
        const savedConnections = data.connections && typeof data.connections === 'object' ? data.connections : {};
        Object.keys(this.connections).forEach((key) => {
            if (Array.isArray(savedConnections[key])) {
                this.connections[key] = clean(savedConnections[key]);
            }
        });
        this.dates = {
            followers: cleanDates(data.dates?.followers),
            following: cleanDates(data.dates?.following),
        };
        this.exportDate = Number.isFinite(data.exportDate) ? data.exportDate : null;
        if (['recent', 'oldest', 'az'].includes(view.sortMode)) {
            this.sortMode = view.sortMode;
            const select = document.getElementById('sortSelect');
            if (select) select.value = view.sortMode;
        }
        const savedAt = Number.isFinite(data.savedAt) ? data.savedAt : Date.now();
        this.updateFileStatus('folderStatus', t('drop.restored', { date: this.dateFormatter.format(savedAt) }), 'success');
        this.checkAnalyzeButton();
        this.analyzeData({ restore: true, activeTab: typeof view.activeTab === 'string' ? view.activeTab : null });
        return true;
    }

    clearHistory() {
        localStorage.removeItem('instagramSnapshots');
        this.history = { lostFollowers: [], newFollowers: [], previous: null };
        this.updateStatistics();
        this.displayResults();
        this.ensureActiveTabVisible();
        this.refreshCarousels();
    }

    updateHistoryNotice() {
        const notice = document.getElementById('historyNotice');
        const text = document.getElementById('historyText');
        if (!notice || !text) {
            return;
        }
        const previous = this.history.previous;
        notice.hidden = !previous;
        if (previous) {
            text.textContent = t('history.compared', {
                date: this.dateFormatter.format(previous.date),
                lost: formatNumber(this.history.lostFollowers.length),
                gained: formatNumber(this.history.newFollowers.length),
            });
        }
    }

    intersection(listA, listB) {
        const setB = this.buildUsernameSet(listB);
        const result = [];
        const seen = new Set();

        listA.forEach((name) => {
            const normalized = this.normalizeUsername(name);
            if (!normalized) {
                return;
            }

            const key = normalized.toLowerCase();
            if (setB.has(key) && !seen.has(key)) {
                seen.add(key);
                result.push(normalized);
            }
        });

        return result;
    }

    difference(listA, listB) {
        const setB = this.buildUsernameSet(listB);
        const result = [];
        const seen = new Set();

        listA.forEach((name) => {
            const normalized = this.normalizeUsername(name);
            if (!normalized) {
                return;
            }

            const key = normalized.toLowerCase();
            if (!setB.has(key) && !seen.has(key)) {
                seen.add(key);
                result.push(normalized);
            }
        });

        return result;
    }

    setStatValue(elementId, value, available = true) {
        const element = document.getElementById(elementId);
        const card = element?.closest('.stat-card');

        if (element) {
            element.textContent = formatNumber(value);
        }

        if (card) {
            card.dataset.available = available ? 'true' : 'false';
        }
    }

    setTabVisibility(tabName, visible) {
        const tabButton = document.querySelector(`[data-tab="${tabName}"]`);
        if (tabButton) {
            tabButton.dataset.available = visible ? 'true' : 'false';
        }
    }

    updateStatistics() {
        this.setStatValue('followersCount', this.followers.length, this.followers.length > 0);
        this.setStatValue('followingCount', this.following.length, this.following.length > 0);
        this.setStatValue('notFollowingCount', this.notFollowingBack.length, this.followers.length > 0 && this.following.length > 0);
        this.setStatValue('mutualCount', this.mutualFollowers.length, this.followers.length > 0 && this.following.length > 0);

        const hasHistory = Boolean(this.history.previous);
        this.setStatValue('lostFollowersCount', this.history.lostFollowers.length, hasHistory);
        this.setStatValue('newFollowersCount', this.history.newFollowers.length, hasHistory);
        this.setStatValue('blockedCount', this.connections.blocked.length, this.connections.blocked.length > 0);
        this.setStatValue('closeFriendsCount', this.connections.close_friends.length, this.connections.close_friends.length > 0);
        this.setStatValue('pendingRequestsCount', this.connections.pending_requests.length, this.connections.pending_requests.length > 0);
        this.setStatValue(
            'closeFriendsNotFollowingCount',
            this.crossAnalysis.closeFriendsNotFollowing.length,
            this.crossAnalysis.closeFriendsNotFollowing.length > 0
        );
        this.setStatValue(
            'stillFollowingAfterUnfollowCount',
            this.crossAnalysis.stillFollowingAfterUnfollow.length,
            this.crossAnalysis.stillFollowingAfterUnfollow.length > 0
        );
    }

    displayResults() {
        this.displayUserList('followersList', this.followers, 'followers');
        this.displayUserList('followingList', this.following, 'following');
        this.displayUserList('notFollowingList', this.notFollowingBack, 'notFollowing');
        this.displayUserList('mutualList', this.mutualFollowers, 'mutual');
        this.displayUserList('lostFollowersList', this.history.lostFollowers, 'lostFollowers');
        this.displayUserList('newFollowersList', this.history.newFollowers, 'newFollowers');
        this.displayUserList('blockedList', this.connections.blocked, 'blocked');
        this.displayUserList('closeFriendsList', this.connections.close_friends, 'close_friends');
        this.displayUserList('pendingRequestsList', this.connections.pending_requests, 'pending_requests');
        this.displayUserList('removedSuggestionsList', this.connections.removed_suggestions, 'removed_suggestions');
        this.displayUserList(
            'blockedInFollowersList',
            this.crossAnalysis.blockedInFollowers,
            'blockedInFollowers'
        );
        this.displayUserList(
            'blockedInFollowingList',
            this.crossAnalysis.blockedInFollowing,
            'blockedInFollowing'
        );
        this.displayUserList(
            'closeFriendsNotFollowingList',
            this.crossAnalysis.closeFriendsNotFollowing,
            'closeFriendsNotFollowing'
        );
        this.displayUserList(
            'stillFollowingAfterUnfollowList',
            this.crossAnalysis.stillFollowingAfterUnfollow,
            'stillFollowingAfterUnfollow'
        );

        this.setTabVisibility('followers', this.followers.length > 0);
        this.setTabVisibility('following', this.following.length > 0);
        this.setTabVisibility('notFollowing', this.notFollowingBack.length > 0);
        this.setTabVisibility('mutual', this.mutualFollowers.length > 0);
        this.setTabVisibility('lostFollowers', Boolean(this.history.previous));
        this.setTabVisibility('newFollowers', Boolean(this.history.previous));
        this.updateHistoryNotice();
        this.setTabVisibility('blocked', this.connections.blocked.length > 0);
        this.setTabVisibility('close_friends', this.connections.close_friends.length > 0);
        this.setTabVisibility('pending_requests', this.connections.pending_requests.length > 0);
        this.setTabVisibility('removed_suggestions', this.connections.removed_suggestions.length > 0);
        this.setTabVisibility('blockedInFollowers', this.crossAnalysis.blockedInFollowers.length > 0);
        this.setTabVisibility('blockedInFollowing', this.crossAnalysis.blockedInFollowing.length > 0);
        this.setTabVisibility('closeFriendsNotFollowing', this.crossAnalysis.closeFriendsNotFollowing.length > 0);
        this.setTabVisibility('stillFollowingAfterUnfollow', this.crossAnalysis.stillFollowingAfterUnfollow.length > 0);

        this.statsPage = 0;
        this.tabsScrollOffset = 0;

        const activeTab = document.querySelector('.tab-btn.active');
        if (!activeTab || activeTab.classList.contains('is-hidden')) {
            const firstVisible = this.getVisibleTabButtons()[0];
            if (firstVisible) {
                this.switchTab(firstVisible.dataset.tab);
                return;
            }
        }

        this.updateDataAccuracyNotice(activeTab?.dataset.tab);
    }

    dateSourceFor(listType) {
        if (listType === 'followers' || listType === 'mutual' || listType === 'newFollowers') {
            return 'followers';
        }
        if (listType === 'following' || listType === 'notFollowing' || listType === 'closeFriendsNotFollowing' || listType === 'stillFollowingAfterUnfollow') {
            return 'following';
        }
        return null;
    }

    getUserDate(username, listType) {
        const source = this.dateSourceFor(listType);
        return source ? this.dates[source].get(username.toLowerCase()) || null : null;
    }

    sortUsers(users, listType) {
        if (this.sortMode === 'az') {
            return [...users].sort((a, b) => a.localeCompare(b, lang === 'en' ? 'en' : 'tr', { sensitivity: 'base' }));
        }
        if (!this.dateSourceFor(listType)) {
            return users;
        }
        const withDate = users.map((name, index) => ({ name, index, date: this.getUserDate(name, listType) }));
        const direction = this.sortMode === 'oldest' ? 1 : -1;
        withDate.sort((a, b) => {
            if (a.date === null && b.date === null) return a.index - b.index;
            if (a.date === null) return 1;
            if (b.date === null) return -1;
            return (a.date - b.date) * direction || a.index - b.index;
        });
        return withDate.map((item) => item.name);
    }

    rerenderLists() {
        Object.entries(this.listRender).forEach(([listType, { containerId, users }]) => {
            this.displayUserList(containerId, users, listType);
        });
        const search = document.getElementById('searchInput');
        this.filterUsers(search ? search.value : '');
    }

    getActiveListUsers() {
        const tab = document.querySelector('.tab-btn.active')?.dataset.tab;
        const entry = tab && this.listRender[tab];
        return entry ? { tab, users: this.sortUsers(entry.users, tab) } : { tab, users: [] };
    }

    setToolStatus(message) {
        const status = document.getElementById('toolStatus');
        if (!status) {
            return;
        }
        status.textContent = message;
        clearTimeout(this.toolStatusTimer);
        this.toolStatusTimer = setTimeout(() => { status.textContent = ''; }, 2500);
    }

    async exportActiveList(format) {
        const { tab, users } = this.getActiveListUsers();
        if (users.length === 0) {
            this.setToolStatus(t('export.empty'));
            return;
        }

        if (format === 'copy') {
            try {
                await navigator.clipboard.writeText(users.join('\n'));
                this.setToolStatus(formatCount('export.copied', users.length));
            } catch {
                this.setToolStatus(t('export.copyFailed'));
            }
            return;
        }

        let content;
        let type;
        if (format === 'csv') {
            const rows = users.map((name) => {
                const date = this.getUserDate(name, tab);
                return [name, `https://www.instagram.com/${name}`, date ? (() => { const d = new Date(date); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })() : ''].join(',');
            });
            content = '\ufeff' + ['username,profile_url,date', ...rows].join('\r\n');
            type = 'text/csv;charset=utf-8';
        } else {
            content = users.join('\n') + '\n';
            type = 'text/plain;charset=utf-8';
        }

        const url = URL.createObjectURL(new Blob([content], { type }));
        const link = document.createElement('a');
        link.href = url;
        link.download = `instagram-${tab}.${format}`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        this.setToolStatus(formatCount('export.saved', users.length));
    }

    displayUserList(containerId, users, listType) {
        const container = document.getElementById(containerId);
        this.listRender[listType] = { containerId, users };
        users = this.sortUsers(users, listType);
        
        if (users.length === 0) {
            container.innerHTML = `
                <div class="empty-state">
                    <i class="fas fa-user-slash"></i>
                    <p>${t('results.emptyList', { list: t(`emptyList.${listType}`) })}</p>
                </div>
            `;
            return;
        }

        container.innerHTML = users.map(username => this.createUserItem(username, listType)).join('');
    }

    createUserItem(username, listType) {
        const firstLetter = username.charAt(0).toUpperCase();
        const instagramUrl = `https://instagram.com/${username}`;
        
        // Determine user status
        const status = this.getUserStatus(username, listType);
        const date = this.getUserDate(username, listType);
        const dateKey = this.dateSourceFor(listType) === 'followers' ? 'results.followedYouOn' : 'results.youFollowedOn';
        const dateLine = date
            ? `<span class="user-date">${t(dateKey, { date: this.dateFormatter.format(date) })}</span>`
            : '';
        
        return `
            <div class="user-item" data-username="${username.toLowerCase()}">
                <div class="user-avatar">${firstLetter}</div>
                <div class="user-info">
                    <div class="user-name">${username}</div>
                    <div class="user-handle">@${username}${dateLine ? ' · ' + dateLine : ''}</div>
                </div>
                <div class="user-status">
                    ${status.badge}
                </div>
                <a href="${instagramUrl}" target="_blank" class="user-link">
                    <i class="fab fa-instagram"></i> ${t('results.profile')}
                </a>
            </div>
        `;
    }

    getUserStatus(username, listType) {
        const isFollower = this.isUsernameInList(username, this.followers);
        const isFollowing = this.isUsernameInList(username, this.following);
        
        if (listType === 'lostFollowers') {
            return {
                badge: `<span class="status-badge status-not-following"><i class="fas fa-user-times"></i> ${t('history.lostBadge')}</span>`
            };
        }

        if (listType === 'newFollowers') {
            return isFollowing
                ? { badge: `<span class="status-badge status-mutual"><i class="fas fa-heart"></i> ${t('feature.mutual')}</span>` }
                : { badge: `<span class="status-badge status-not-follower"><i class="fas fa-user-plus"></i> ${t('results.notFollowing')}</span>` };
        }

        if (listType === 'mutual') {
            return {
                badge: `<span class="status-badge status-mutual"><i class="fas fa-heart"></i> ${t('feature.mutual')}</span>`
            };
        }
        
        if (listType === 'notFollowing') {
            if (isFollower) {
                return {
                    badge: `<span class="status-badge status-mutual"><i class="fas fa-heart"></i> ${t('feature.mutual')}</span>`
                };
            }

            return {
                badge: `<span class="status-badge status-not-following"><i class="fas fa-user-times"></i> ${t('results.notFollower')}</span>`
            };
        }
        
        if (listType === 'followers') {
            if (isFollowing) {
                return {
                    badge: `<span class="status-badge status-mutual"><i class="fas fa-heart"></i> ${t('feature.mutual')}</span>`
                };
            } else {
                return {
                    badge: `<span class="status-badge status-not-follower"><i class="fas fa-user-plus"></i> ${t('results.notFollowing')}</span>`
                };
            }
        }
        
        if (listType === 'following') {
            if (isFollower) {
                return {
                    badge: `<span class="status-badge status-mutual"><i class="fas fa-heart"></i> ${t('feature.mutual')}</span>`
                };
            } else {
                return {
                    badge: `<span class="status-badge status-not-following"><i class="fas fa-user-times"></i> ${t('results.notFollower')}</span>`
                };
            }
        }
        
        return { badge: '' };
    }

    switchTab(tabName) {
        const targetButton = document.querySelector(`[data-tab="${tabName}"]`);
        if (!targetButton || targetButton.classList.contains('is-hidden')) {
            return;
        }

        document.querySelectorAll('.tab-btn').forEach(btn => {
            btn.classList.remove('active');
        });
        targetButton.classList.add('active');

        // Update tab content
        document.querySelectorAll('.user-list').forEach(list => {
            list.classList.remove('active');
        });

        const targetList = this.tabLists[tabName];
        if (targetList) {
            document.getElementById(targetList).classList.add('active');
        }
        
        // Clear search when switching tabs
        document.getElementById('searchInput').value = '';
        this.filterUsers('');
        this.updateDataAccuracyNotice(tabName);
        this.refreshTabsCarousel();
        if (this.followers.length > 0) {
            this.saveView();
        }
    }

    updateDataAccuracyNotice(tabName) {
        const notice = document.getElementById('listAccuracyNotice');
        if (!notice) {
            return;
        }

        notice.hidden = !this.dataAccuracyNoticeTabs.has(tabName);
    }

    filterUsers(searchTerm) {
        const activeList = document.querySelector('.user-list.active');
        if (!activeList) return;

        const userItems = activeList.querySelectorAll('.user-item');
        const searchLower = searchTerm.toLocaleLowerCase(lang === 'tr' ? 'tr' : 'en').replaceAll('\u0131', 'i');

        userItems.forEach(item => {
            const username = item.dataset.username;
            const isVisible = username.includes(searchLower);
            item.style.display = isVisible ? 'flex' : 'none';
        });

        // Show/hide empty state for search
        const visibleItems = activeList.querySelectorAll('.user-item[style="display: flex"], .user-item:not([style*="display: none"])');
        const emptyState = activeList.querySelector('.empty-state:not(.search-empty)');
        
        activeList.querySelector('.search-empty')?.remove();
        if (visibleItems.length === 0 && searchTerm && !emptyState) {
            const searchEmptyState = document.createElement('div');
            searchEmptyState.className = 'empty-state search-empty';
            searchEmptyState.innerHTML = '<i class="fas fa-search"></i><p></p>';
            searchEmptyState.querySelector('p').textContent = t('search.empty', { query: searchTerm });
            activeList.appendChild(searchEmptyState);
        }
    }

    clearAll() {
        this.followers = [];
        this.following = [];
        this.notFollowingBack = [];
        this.mutualFollowers = [];
        this.history = { lostFollowers: [], newFollowers: [], previous: null };
        this.listRender = {};
        localStorage.removeItem('instagramAnalysis');
        localStorage.removeItem('instagramAnalysisView');
        this.followerSet = new Set();
        this.followingSet = new Set();
        this.resetConnectionData();
        this.crossAnalysis = {
            blockedInFollowers: [],
            blockedInFollowing: [],
            closeFriendsNotFollowing: [],
            stillFollowingAfterUnfollow: [],
        };

        document.getElementById('followersFile').value = '';
        document.getElementById('followingFile').value = '';
        const folderInput = document.getElementById('folderFile');
        if (folderInput) {
            folderInput.value = '';
        }

        this.updateFileStatus('followersStatus', '', '');
        this.updateFileStatus('followingStatus', '', '');
        this.updateFileStatus('folderStatus', '', '');

        // Hide results
        document.getElementById('resultsSection').style.display = 'none';
        this.closeFeaturesPanel();
        const notice = document.getElementById('listAccuracyNotice');
        if (notice) {
            notice.hidden = true;
        }

        // Update back button visibility
        this.updateBackButtonVisibility();

        // Disable analyze button
        document.getElementById('analyzeBtn').disabled = true;

        // Clear search
        document.getElementById('searchInput').value = '';

        // Reset to first visible tab
        const firstVisibleTab = this.getVisibleTabButtons()[0];
        if (firstVisibleTab) {
            this.switchTab(firstVisibleTab.dataset.tab);
        }

        // Smooth scroll to top
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    showLoading(show) {
        document.getElementById('loading').style.display = show ? 'flex' : 'none';
    }

    sleep(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    toggleHowTo(force) {
        const panel = document.getElementById('howto');
        if (!panel) {
            return;
        }
        const open = typeof force === 'boolean' ? force : panel.hidden;
        panel.hidden = !open;
        document.querySelectorAll('[data-howto-toggle]').forEach((button) => {
            button.setAttribute('aria-expanded', String(open));
        });
        if (open) {
            this.refreshCarousels?.();
            panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
        } else {
            document.getElementById('upload')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
    }

    closeModal() {
        this.toggleHowTo(false);
    }

}

// Initialize the application when DOM is loaded
document.addEventListener('DOMContentLoaded', async () => {
    try {
        await loadI18n();
        applyI18n(document);
    } catch (error) {
        document.getElementById('i18nLoadError').hidden = false;
        console.error('Could not load translations:', error);
        return;
    }
    window.instagramAnalyzer = new InstagramAnalyzer();
    window.instagramAnalyzer.restoreAnalysis();
    // Aynı sayfaya giden bağlantılar (marka, Ana Sayfa) sayfayı yenilemesin: başa kaydır
    document.querySelectorAll('a[href="./"], a[href="index.html"]').forEach((link) => {
        link.addEventListener('click', (event) => {
            if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
                return;
            }
            const url = new URL(link.href, location.href);
            const samePath = (path) => path.replace(/index\.html$/, '');
            if (samePath(url.pathname) === samePath(location.pathname)) {
                event.preventDefault();
                window.scrollTo({ top: 0, behavior: 'smooth' });
            }
        });
    });
    initializeShortcuts();
    initializeTabRipples();
    initializeWizard();
});

// Add some utility functions for better UX
function initializeShortcuts() {
    // Add smooth scrolling for all internal links
    document.querySelectorAll('a[href^="#"]').forEach(anchor => {
        anchor.addEventListener('click', function (e) {
            e.preventDefault();
            const target = document.querySelector(this.getAttribute('href'));
            if (target) {
                target.scrollIntoView({ behavior: 'smooth' });
            }
        });
    });

    // Add keyboard shortcuts
    document.addEventListener('keydown', (e) => {
        // Ctrl/Cmd + K to focus search
        if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
            e.preventDefault();
            const searchInput = document.getElementById('searchInput');
            if (searchInput && !searchInput.disabled) {
                searchInput.focus();
            }
        }
        
        // Ctrl/Cmd + D to toggle theme
        if ((e.ctrlKey || e.metaKey) && e.key === 'd') {
            e.preventDefault();
            const analyzer = window.instagramAnalyzer;
            if (analyzer) {
                analyzer.toggleTheme();
            }
        }
        
    });
}

// Tab buttons ripple effect
function initializeTabRipples() {
    const tabButtons = document.querySelectorAll('.tab-btn');
    tabButtons.forEach(button => {
        button.addEventListener('click', function(e) {
            const ripple = document.createElement('span');
            const rect = button.getBoundingClientRect();
            const size = Math.max(rect.width, rect.height);
            const x = e.clientX - rect.left - size / 2;
            const y = e.clientY - rect.top - size / 2;

            ripple.style.width = ripple.style.height = size + 'px';
            ripple.style.left = x + 'px';
            ripple.style.top = y + 'px';
            ripple.classList.add('ripple');

            button.querySelectorAll('.ripple').forEach((existing) => existing.remove());
            button.appendChild(ripple);

            setTimeout(() => {
                ripple.remove();
            }, 600);
        });
    });
}

// Wizard carousel keyboard navigation and animation
function initializeWizard() {
    const steps = document.querySelectorAll('.wizard-step');
    const leftBtn = document.querySelector('.wizard-arrow-left');
    const rightBtn = document.querySelector('.wizard-arrow-right');
    let current = 0;
    function showStep(idx, direction = 0) {
      steps.forEach((step, i) => {
        if (i === idx) {
          step.style.display = 'flex';
          step.classList.remove('fade-in-left', 'fade-in-right');
          if (direction < 0) step.classList.add('fade-in-left');
          if (direction > 0) step.classList.add('fade-in-right');
        } else {
          step.style.display = 'none';
          step.classList.remove('fade-in-left', 'fade-in-right');
        }
      });
      leftBtn.disabled = (idx === 0);
      rightBtn.disabled = (idx === steps.length - 1);
    }
    leftBtn.addEventListener('click', () => {
      if (current > 0) { current--; showStep(current, -1); }
    });
    rightBtn.addEventListener('click', () => {
      if (current < steps.length - 1) { current++; showStep(current, 1); }
    });
    document.addEventListener('keydown', (e) => {
      if (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA') return;
      if (document.getElementById('resultsSection')?.style.display !== 'none') return;
      if (e.key === 'ArrowLeft') {
        if (current > 0) { current--; showStep(current, -1); }
      }
      if (e.key === 'ArrowRight') {
        if (current < steps.length - 1) { current++; showStep(current, 1); }
      }
    });
    showStep(current);
}
