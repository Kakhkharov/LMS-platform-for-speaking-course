import React, { useMemo, useRef, useState } from 'react';

// Menyu: kompyuter va mobil uchun bitta ro'yxat.
const NAV_GROUPS = [
  {
    label: 'Umumiy',
    items: [
      { id: 'dashboard', icon: 'dashboard', label: 'Dashboard' },
      { id: 'home', icon: 'home', label: 'Bosh sahifa' }
    ]
  },
  {
    label: 'Talabalar',
    items: [
      { id: 'students', icon: 'group', label: 'Talabalar' },
      { id: 'progress', icon: 'monitoring', label: 'Progress' },
      { id: 'leaderboard', icon: 'leaderboard', label: 'Leaderboard' },
      { id: 'chats', icon: 'forum', label: 'Chatlar', badge: 'chats' },
      { id: 'reports', icon: 'flag', label: 'Xabarlar', badge: 'reports' }
    ]
  },
  {
    label: "Ta'lim",
    items: [
      { id: 'tasks', icon: 'assignment', label: 'Homework' },
      { id: 'challenges', icon: 'military_tech', label: '30 day Challenge' },
      { id: 'courses', icon: 'smart_display', label: 'Videolar' },
      { id: 'categories', icon: 'category', label: 'Kategoriyalar' },
      { id: 'tests', icon: 'quiz', label: 'Testlar' },
      { id: 'test-results', icon: 'grade', label: 'Test natijalari' },
      { id: 'library', icon: 'menu_book', label: 'Library' },
      { id: 'live-classes', icon: 'videocam', label: 'Live Classes' },
      { id: 'practise', icon: 'mic', label: 'Speaking Practise' },
      { id: 'learning', icon: 'school', label: 'Grammar & IELTS' }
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
const ALL_ITEMS = NAV_GROUPS.flatMap((g) => g.items);

export const getPageLabel = (page) => ALL_ITEMS.find((i) => i.id === page)?.label || 'Boshqaruv';

export function AdminSidebar({ page, onNavigate, badges = {}, brandName, logoSrc, profile, avatarSrc, fallbackAvatar, onLogout, onHelp, onClose = null }) {
  return (
    <div className="admin-sidebar">
      <div className="admin-brand">
        <button type="button" onClick={() => onNavigate('dashboard')} className="flex items-center gap-3 min-w-0 cursor-pointer">
          <img src={logoSrc} alt="" className="h-10 w-auto max-w-[52px] object-contain shrink-0" />
          <span className="min-w-0 text-left">
            <span className="admin-brand-name">{brandName}</span>
            <span className="admin-muted block text-xs">Boshqaruv paneli</span>
          </span>
        </button>
        {onClose && (
          <button type="button" onClick={onClose} aria-label="Menyuni yopish" className="admin-icon-btn">
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        )}
      </div>

      <nav aria-label="Asosiy menyu" className="admin-nav">
        {NAV_GROUPS.map((group) => (
          <div key={group.label}>
            <p className="admin-nav-label">{group.label}</p>
            {group.items.map((item) => {
              const count = item.badge ? Number(badges[item.badge] || 0) : 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`nav-${item.id}`}
                  aria-current={page === item.id ? 'page' : undefined}
                  onClick={() => onNavigate(item.id)}
                  className="admin-nav-item"
                >
                  <span className="material-symbols-outlined">{item.icon}</span>
                  <span className="flex-1 text-left truncate">{item.label}</span>
                  {count > 0 && <span className="admin-count">{count > 99 ? '99+' : count}</span>}
                </button>
              );
            })}
          </div>
        ))}
        <button type="button" onClick={onHelp} className="admin-nav-item">
          <span className="material-symbols-outlined">help</span>
          <span className="flex-1 text-left">Yordam</span>
        </button>
      </nav>

      <div className="admin-profile">
        <button type="button" onClick={() => onNavigate('settings')} className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer text-left">
          <img
            src={avatarSrc}
            alt=""
            className="w-10 h-10 rounded-full object-cover shrink-0"
            onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = fallbackAvatar; }}
          />
          <span className="min-w-0">
            <span className="block text-sm admin-strong truncate">{profile.name}</span>
            <span className="block text-xs admin-muted truncate">{profile.role}</span>
          </span>
        </button>
        <button type="button" onClick={onLogout} title="Chiqish" aria-label="Chiqish" className="admin-icon-btn">
          <span className="material-symbols-outlined text-[20px]">logout</span>
        </button>
      </div>
    </div>
  );
}

// Yuqori paneldagi qidiruv: bo'limlarni nomi bo'yicha topadi.
export function PageSearch({ onNavigate }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef(null);
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? ALL_ITEMS.filter((i) => i.label.toLowerCase().includes(q)).slice(0, 7) : [];
  }, [query]);

  const go = (id) => {
    onNavigate(id);
    setQuery('');
    setOpen(false);
    inputRef.current?.blur();
  };

  return (
    <div className="admin-search">
      <span className="material-symbols-outlined">search</span>
      <input
        ref={inputRef}
        type="search"
        role="combobox"
        aria-expanded={open && results.length > 0}
        aria-controls="admin-page-results"
        aria-label="Bo'lim qidirish"
        placeholder="Bo'lim qidirish..."
        value={query}
        onChange={(e) => { setQuery(e.target.value); setActive(0); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, results.length - 1)); }
          if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
          if (e.key === 'Enter' && results[active]) go(results[active].id);
          if (e.key === 'Escape') { setQuery(''); setOpen(false); }
        }}
      />
      {open && query.trim() && (
        <ul id="admin-page-results" role="listbox" className="admin-popover">
          {results.length === 0 && <li className="px-3 py-2 text-sm admin-muted">Bunday bo'lim topilmadi</li>}
          {results.map((item, i) => (
            <li key={item.id} role="option" aria-selected={i === active}>
              <button type="button" onMouseDown={(e) => { e.preventDefault(); go(item.id); }} className="admin-nav-item">
                <span className="material-symbols-outlined">{item.icon}</span>
                <span>{item.label}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
