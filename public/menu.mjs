// Navigation per role. Store owners never see signal thresholds, matching rules or the full action library.
export const ownerMenu = { overview: '매장 홈', data: '매출·비용·손익', records: '월별 자료', reports: '경영 리포트',
  actions: '내 액션', profile: '매장 설정', support: '문의·건의' };
export const ruleMenu = { library: '액션플랜 라이브러리', rules: '매칭 설정' };

// Forms that change the matching configuration. Ignored unless the user may manage rules.
export const ruleForms = new Set(['signals-form', 'settings-form', 'concerns-form', 'add-concern', 'rules-form', 'add-rule', 'library-edit']);

/**
 * admin / reviewer: Supabase staff roles. localAdmin: local demo mode opened with ?admin=1.
 */
export function menuFor({ admin = false, reviewer = false, localAdmin = false } = {}) {
  if (admin) return { admin: '관리자 운영', reviews: '리포트 검수', ...ruleMenu };
  if (reviewer) return { reviews: '리포트 검수' };
  return localAdmin ? { ...ownerMenu, ...ruleMenu } : { ...ownerMenu };
}
