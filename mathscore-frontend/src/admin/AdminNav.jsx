import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

// Menyu: kompyuter va mobil uchun bitta ro'yxat. children - ichki bo'limlar (rangli nuqtali daraxt).
const NAV_GROUPS = [
  {
    label: 'Umumiy',
    items: [
      { id: 'dashboard', icon: 'grid_view', label: 'Dashboard' },
      { id: 'home', icon: 'home', label: 'Bosh sahifa' }
    ]
  },
  {
    label: 'Talabalar',
    items: [
      { id: 'students', icon: 'group', label: 'Talabalar' },
      { id: 'progress', icon: 'monitoring', label: 'Progress' },
      { id: 'leaderboard', icon: 'leaderboard', label: 'Leaderboard' },
      { id: 'chats', icon: 'chat_bubble', label: 'Chatlar', badge: 'chats' },
      { id: 'reports', icon: 'flag', label: 'Xabarlar', badge: 'reports' }
    ]
  },
  {
    label: "Ta'lim",
    items: [
      { id: 'tasks', icon: 'assignment', label: 'Homework' },
      { id: 'challenges', icon: 'calendar_today', label: '30 day Challenge' },
      {
        id: 'group-videos', icon: 'smart_display', label: 'Videolar',
        children: [
          { id: 'courses', label: 'Video darslar', color: '#c8f031' },
          { id: 'categories', label: 'Kategoriyalar', color: '#ff8a4c' },
          { id: 'live-classes', label: 'Live Classes', color: '#a78bfa' }
        ]
      },
      {
        id: 'group-tests', icon: 'quiz', label: 'Testlar',
        children: [
          { id: 'tests', label: "Testlar ro'yxati", color: '#c8f031' },
          { id: 'test-results', label: 'Test natijalari', color: '#ff8a4c' }
        ]
      },
      {
        id: 'group-practice', icon: 'layers', label: 'Mashqlar',
        children: [
          { id: 'practise', label: 'Speaking Practise', color: '#c8f031' },
          { id: 'learning', label: 'Grammar & IELTS', color: '#ff8a4c' },
          { id: 'library', label: 'Library', color: '#a78bfa' }
        ]
      }
    ]
  },
  {
    label: 'Tizim',
    items: [
      { id: 'support-admins', icon: 'admin_panel_settings', label: 'Support admin' },
      { id: 'design', icon: 'palette', label: 'Design' },
      { id: 'settings', icon: 'settings', label: 'Sozlamalar' }
    ]
  }
];
const TOP_ITEMS = NAV_GROUPS.flatMap((g) => g.items);
const ALL_PAGES = TOP_ITEMS.flatMap((i) => (i.children ? i.children.map((c) => ({ ...c, icon: i.icon })) : [i]));
const parentOf = (page) => TOP_ITEMS.find((i) => i.children?.some((c) => c.id === page))?.id;

export const getPageLabel = (page) => ALL_PAGES.find((i) => i.id === page)?.label || 'Boshqaruv';

const Icon = ({ name }) => <span className="material-symbols-outlined" aria-hidden="true">{name}</span>;

export function AdminSidebar({
  page, onNavigate, badges = {}, brandName, logoSrc, profile, avatarSrc, fallbackAvatar,
  onLogout, onHelp, darkMode, onToggleDark, collapsed = false, onToggleCollapsed, onClose = null
}) {
  const [query, setQuery] = useState('');
  const [openGroups, setOpenGroups] = useState(() => new Set([parentOf(page)].filter(Boolean)));
  const [menuOpen, setMenuOpen] = useState(false);
  const [tip, setTip] = useState(null);
  const searchRef = useRef(null);
  const profileRef = useRef(null);
  const tipTimer = useRef(null);
  const isDrawer = Boolean(onClose);

  useEffect(() => {
    const parent = parentOf(page);
    if (parent) setOpenGroups((prev) => (prev.has(parent) ? prev : new Set(prev).add(parent)));
  }, [page]);

  useEffect(() => { setTip(null); }, [collapsed]);
  useEffect(() => () => clearTimeout(tipTimer.current), []);

  const focusSearch = () => {
    if (collapsed) onToggleCollapsed();
    setTimeout(() => searchRef.current?.focus(), 60);
  };

  useEffect(() => {
    if (isDrawer) return undefined;
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); focusSearch(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  useEffect(() => {
    if (!menuOpen) return undefined;
    const close = (e) => {
      if (e.type === 'keydown' ? e.key === 'Escape' : !profileRef.current?.contains(e.target)) setMenuOpen(false);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, [menuOpen]);

  const go = (id) => { setTip(null); setQuery(''); setMenuOpen(false); onNavigate(id); };

  // Yig'ilgan holatda nom yon tomonda chiqadi; ichki bo'limlar ham shu yerda ochiladi.
  const showTip = (item, count) => (e) => {
    if (!collapsed) return;
    clearTimeout(tipTimer.current);
    const r = e.currentTarget.getBoundingClientRect();
    setTip({ item, count, left: r.right + 14, top: r.top + r.height / 2 });
  };
  const hideTip = () => { tipTimer.current = setTimeout(() => setTip(null), 140); };

  const renderItem = (item) => {
    const count = item.badge ? Number(badges[item.badge] || 0) : 0;
    const tipProps = { onMouseEnter: showTip(item, count), onFocus: showTip(item, count), onMouseLeave: hideTip, onBlur: hideTip };
    if (item.children) {
      const expanded = openGroups.has(item.id) && !collapsed;
      const inside = item.children.some((c) => c.id === page);
      return (
        <div key={item.id}>
          <button
            type="button"
            {...tipProps}
            data-testid={`nav-${item.id}`}
            aria-label={collapsed ? item.label : undefined}
            aria-expanded={collapsed ? tip?.item.id === item.id : expanded}
            onClick={(e) => {
              if (collapsed) { showTip(item, 0)(e); return; }
              setOpenGroups((prev) => {
                const next = new Set(prev);
                if (!next.delete(item.id)) next.add(item.id);
                return next;
              });
            }}
            className={`glass-item ${inside && !expanded ? 'is-active' : ''}`}
          >
            <Icon name={item.icon} />
            <span className="glass-label">{item.label}</span>
            <span className={`glass-label glass-chevron ${expanded ? 'is-open' : ''}`}><Icon name="expand_more" /></span>
          </button>
          {expanded && (
            <div className="glass-tree">
              {item.children.map((child) => (
                <button
                  key={child.id}
                  type="button"
                  data-testid={`nav-${child.id}`}
                  aria-current={page === child.id ? 'page' : undefined}
                  onClick={() => go(child.id)}
                  className="glass-child"
                >
                  <i style={{ background: child.color }} />
                  <span className="truncate">{child.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      );
    }
    return (
      <button
        key={item.id}
        type="button"
        {...tipProps}
        data-testid={`nav-${item.id}`}
        aria-label={collapsed ? `${item.label}${count ? `, ${count} ta yangi` : ''}` : undefined}
        aria-current={page === item.id ? 'page' : undefined}
        onClick={() => go(item.id)}
        className={`glass-item ${page === item.id ? 'is-active' : ''}`}
      >
        <Icon name={item.icon} />
        <span className="glass-label">{item.label}</span>
        {count > 0 && (collapsed ? <span className="glass-dot" /> : <span className="glass-count">{count > 99 ? '99+' : count}</span>)}
      </button>
    );
  };

  const q = query.trim().toLowerCase();
  const found = q ? ALL_PAGES.filter((i) => i.label.toLowerCase().includes(q)) : null;

  return (
    <div className={`glass-sidebar ${collapsed ? 'is-collapsed' : ''}`}>
      <div className="glass-brand">
        <button type="button" onClick={() => go('dashboard')} title={brandName} className="glass-brand-btn">
          <span className="glass-logo"><img src={logoSrc} alt="" /></span>
          <span className="glass-label min-w-0">
            <span className="glass-brand-name">{brandName}</span>
            <span className="glass-sub">Boshqaruv paneli</span>
          </span>
        </button>
        <button
          type="button"
          onClick={onClose || onToggleCollapsed}
          data-testid="sidebar-toggle"
          aria-label={isDrawer ? 'Menyuni yopish' : collapsed ? 'Menyuni kengaytirish' : "Menyuni yig'ish"}
          className="glass-toggle"
        >
          <Icon name={isDrawer ? 'close' : collapsed ? 'chevron_right' : 'chevron_left'} />
        </button>
      </div>

      {collapsed ? (
        <button type="button" onClick={focusSearch} aria-label="Bo'lim qidirish" className="glass-item glass-search-icon"><Icon name="search" /></button>
      ) : (
        <label className="glass-search">
          <Icon name="search" />
          <input
            ref={searchRef}
            type="text"
            aria-label="Bo'lim qidirish"
            placeholder="Bo'lim qidirish"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') { setQuery(''); e.currentTarget.blur(); }
              if (e.key === 'Enter' && found?.length) { go(found[0].id); e.currentTarget.blur(); }
            }}
          />
          {!isDrawer && <kbd>Ctrl K</kbd>}
        </label>
      )}

      <nav aria-label="Asosiy menyu" className="glass-nav">
        {found ? (
          found.length ? found.map(renderItem) : <p className="glass-empty">Bunday bo'lim topilmadi</p>
        ) : NAV_GROUPS.map((group) => (
          <div key={group.label} className="glass-group">
            <p className="glass-heading">{group.label}</p>
            {group.items.map(renderItem)}
          </div>
        ))}
      </nav>

      <button
        type="button"
        role="switch"
        aria-checked={darkMode}
        aria-label="Tungi rejim"
        data-testid="admin-theme-toggle"
        onClick={onToggleDark}
        onMouseEnter={showTip({ id: 'theme', label: darkMode ? 'Kunduzgi rejim' : 'Tungi rejim' }, 0)}
        onMouseLeave={hideTip}
        className="glass-item glass-theme"
      >
        <Icon name={darkMode ? 'dark_mode' : 'light_mode'} />
        <span className="glass-label">Tungi rejim</span>
        <span className="glass-label glass-switch" />
      </button>

      <div className="glass-profile" ref={profileRef}>
        {menuOpen && (
          <div role="menu" className="glass-menu">
            <button type="button" role="menuitem" onClick={() => go('settings')}><Icon name="settings" />Sozlamalar</button>
            <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); onHelp(); }}><Icon name="help" />Yordam</button>
            <button type="button" role="menuitem" data-testid="admin-logout" onClick={onLogout}><Icon name="logout" />Chiqish</button>
          </div>
        )}
        <button
          type="button"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          aria-label={`${profile.name}, profil menyusi`}
          data-testid="admin-profile"
          onClick={() => setMenuOpen((v) => !v)}
          className="glass-profile-btn"
        >
          <span className="glass-avatar">
            <img src={avatarSrc} alt="" onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = fallbackAvatar; }} />
          </span>
          <span className="glass-label min-w-0 flex-1">
            <span className="glass-name">{profile.name}</span>
            <span className="glass-sub">{profile.role}</span>
          </span>
          <span className="glass-label glass-updown"><Icon name="unfold_more" /></span>
        </button>
      </div>

      {tip && createPortal(
        <div
          className={`glass-tip ${tip.item.children ? 'has-children' : ''}`}
          style={{ left: tip.left, top: tip.top }}
          onMouseEnter={() => clearTimeout(tipTimer.current)}
          onMouseLeave={hideTip}
          onFocus={() => clearTimeout(tipTimer.current)}
          onBlur={hideTip}
        >
          <span className="glass-tip-title">{tip.item.label}{tip.count > 0 && <b>{tip.count}</b>}</span>
          {tip.item.children?.map((child) => (
            <button key={child.id} type="button" onClick={() => go(child.id)} aria-current={page === child.id ? 'page' : undefined}>
              <i style={{ background: child.color }} />{child.label}
            </button>
          ))}
        </div>,
        document.body
      )}
    </div>
  );
}
