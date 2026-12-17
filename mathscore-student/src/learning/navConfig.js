// Sidebar groups for the learning sections, kept as config so a group can be moved
// (e.g. into its own top-level "IELTS" group) without touching the sidebar code.

export const IELTS_SPEAKING_GROUP = {
  key: 'ielts-speaking',
  name: 'IELTS Speaking',
  icon: 'ielts',
  page: 'ielts-speaking', // landing page with 3 big cards (useful on mobile)
  hasSubmenu: true,
  subItems: [
    { name: 'Speaking Part 1', icon: 'chat', page: 'ielts-part1' },
    { name: 'Speaking Part 2', icon: 'style', page: 'ielts-part2' },
    { name: 'Speaking Part 3', icon: 'forum', page: 'ielts-part3' }
  ]
};

export const IELTS_PAGES = ['ielts-speaking', 'ielts-part1', 'ielts-part2', 'ielts-part3'];
