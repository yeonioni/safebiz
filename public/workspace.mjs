const appId = 'safebiz';
const localKey = 'safebiz.workspace.v1';
const sessionKey = 'safebiz.session.v1';
const signupVerifierKey = 'safebiz.signup-pkce.v1';

export function initialWorkspace(configuration) {
  const stores = [
    { id: 'safe-hansik', name: '세이프한식당' },
    { id: 'woodong-gukbap', name: '우동 돼지국밥' },
    { id: 'haeun-noodles', name: '해운국수' },
    { id: 'dongbaek-table', name: '동백식탁' },
  ];
  const complete = {
    sales: 1000000, transactions: 100, food: 390000, labor: 100000,
    rent: 50000, management: 10000, utilities: 20000, advertising: 10000, otherFixed: 10000, otherVariable: 10000,
    weekdays: [95000, 99000, 100000, 101000, 110000, 116000, 107000],
    suppliers: [{ name: '해운식자재', amount: 390000 }],
  };
  return structuredClone({
    stores, configuration, reports: [], changes: [],
    records: {
      'safe-hansik': {
        '2026-09': complete,
        '2026-10': { ...complete, food: 411000, otherVariable: 11000,
          suppliers: [{ name: '해운식자재', amount: 411000 }], concerns: ['G3', 'G5'] },
      },
      'woodong-gukbap': {
        '2026-09': { sales: 1000000, transactions: 100 },
        '2026-10': { sales: 840000, transactions: 90 },
      },
      'haeun-noodles': {
        '2026-09': complete,
        '2026-10': { ...complete, concerns: ['G4'] },
      },
      'dongbaek-table': {
        '2026-09': complete,
        '2026-10': complete,
      },
    },
  });
}

function saveConflict() {
  return new Error('다른 창에서 자료가 변경되었습니다. 새로고침한 뒤 다시 저장해 주세요.');
}

export function localRepository(initial) {
  const read = () => JSON.parse(localStorage.getItem(localKey)) || { revision: 0, state: initial };
  return {
    load: async () => read(),
    save: async (state, revision) => {
      if (read().revision !== revision) throw saveConflict();
      const saved = { state, revision: revision + 1 };
      localStorage.setItem(localKey, JSON.stringify(saved));
      return saved;
    },
  };
}

export function supabaseRepository(config, initial) {
  let session = JSON.parse(sessionStorage.getItem(sessionKey));
  const setSession = next => {
    session = next;
    if (next) sessionStorage.setItem(sessionKey, JSON.stringify(next));
    else sessionStorage.removeItem(sessionKey);
  };
  const request = async (pathname, options = {}, accessToken) => {
    const response = await fetch(new URL(pathname, config.url), {
      ...options, headers: {
        apikey: config.key, 'Content-Type': 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        ...options.headers,
      },
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      const error = new Error(data?.message || data?.msg || '서버 요청을 처리하지 못했습니다.');
      error.status = response.status;
      error.code = data?.code;
      throw error;
    }
    return data;
  };
  const token = async (force = false) => {
    if (!session) throw new Error('로그인이 필요합니다.');
    if (force || session.expires_at * 1000 < Date.now() + 30000) {
      try {
        setSession(await request('/auth/v1/token?grant_type=refresh_token', {
          method: 'POST', body: JSON.stringify({ refresh_token: session.refresh_token }),
        }));
      } catch (error) {
        if ([400, 401, 403].includes(error.status)) setSession(null);
        throw error;
      }
    }
    return session.access_token;
  };
  const dataRequest = async (path, options) => {
    try {
      return await request(path, options, await token());
    } catch (error) {
      if (error.status !== 401 || !session) throw error;
      return request(path, options, await token(true));
    }
  };
  const table = '/rest/v1/safebiz_workspaces';
  const selection = () => `app_id=eq.${appId}&owner_id=eq.${encodeURIComponent(session.user.id)}`;
  return {
    get user() { return session?.user || null; },
    get isAdmin() { return session?.user?.app_metadata?.safebiz_role === 'admin'; },
    get canReview() { return ['admin', 'reviewer'].includes(session?.user?.app_metadata?.safebiz_role); },
    listReviews() {
      return dataRequest('/rest/v1/safebiz_report_reviews?select=id,report,status,created_at&order=created_at.desc');
    },
    approveReview(id) {
      return dataRequest('/rest/v1/rpc/safebiz_approve_review', { method: 'POST', body: JSON.stringify({ review_id: id }) });
    },
    async publicationSettings() {
      return (await dataRequest('/rest/v1/safebiz_publication_settings?select=auto_publish&singleton=eq.true'))[0];
    },
    savePublicationSettings(enabled) {
      return dataRequest('/rest/v1/safebiz_publication_settings?singleton=eq.true', { method: 'PATCH', body: JSON.stringify({ auto_publish: enabled }) });
    },
    listInquiries() {
      return dataRequest('/rest/v1/safebiz_inquiries?select=id,owner_id,store_name,report_id,kind,category,title,body,status,answer,created_at,replied_at&order=created_at.desc');
    },
    createInquiry(inquiry) {
      return dataRequest('/rest/v1/safebiz_inquiries', { method: 'POST', body: JSON.stringify(inquiry) });
    },
    async inquiryPhotos(id) {
      const [ticket] = await dataRequest(`/rest/v1/safebiz_inquiries?id=eq.${encodeURIComponent(id)}&select=photos`);
      return ticket?.photos || [];
    },
    answerInquiry(ticketId, status, answer) {
      return dataRequest('/rest/v1/rpc/safebiz_answer_inquiry', { method: 'POST',
        body: JSON.stringify({ ticket_id: ticketId, next_status: status, reply: answer }) });
    },
    operationsOverview() {
      return dataRequest('/rest/v1/rpc/safebiz_operations_overview', { method: 'POST', body: '{}' });
    },
    viewMember(id, reason) {
      return dataRequest('/rest/v1/rpc/safebiz_view_member', { method: 'POST', body: JSON.stringify({ member_id: id, access_reason: reason }) });
    },
    accessLog() {
      return dataRequest('/rest/v1/safebiz_access_log?select=actor_id,owner_id,reason,accessed_at&order=accessed_at.desc&limit=100');
    },
    async signUp(email, password, redirectTo) {
      const verifier = Array.from(crypto.getRandomValues(new Uint8Array(32)), value => value.toString(16).padStart(2, '0')).join('');
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
      const challenge = btoa(String.fromCharCode(...hash)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
      const result = await request(`/auth/v1/signup?${new URLSearchParams({ redirect_to: redirectTo })}`, {
        method: 'POST', body: JSON.stringify({ email, password, code_challenge: challenge, code_challenge_method: 's256' }),
      });
      if (result?.access_token && result.refresh_token && result.user) {
        localStorage.removeItem(signupVerifierKey);
        setSession(result);
        return true;
      }
      localStorage.setItem(signupVerifierKey, verifier);
      return false;
    },
    async confirmSignUp(code) {
      const verifier = localStorage.getItem(signupVerifierKey);
      if (!verifier) throw new Error('이메일 인증을 마쳤다면 가입할 때 정한 비밀번호로 로그인해 주세요.');
      if (!code) throw new Error('이 인증 링크를 사용할 수 없어요. 이메일에서 최신 인증 링크를 다시 열어 주세요.');
      setSession(await request('/auth/v1/token?grant_type=pkce', { method: 'POST',
        body: JSON.stringify({ auth_code: code, code_verifier: verifier }) }));
      if (localStorage.getItem(signupVerifierKey) === verifier) localStorage.removeItem(signupVerifierKey);
    },
    async signIn(email, password) {
      setSession(await request('/auth/v1/token?grant_type=password', {
        method: 'POST', body: JSON.stringify({ email, password }),
      }));
    },
    async signOut() {
      const accessToken = session?.access_token;
      setSession(null);
      if (accessToken) await request('/auth/v1/logout?scope=local', { method: 'POST' }, accessToken).catch(() => {});
    },
    async load() {
      await token();
      const [existing] = await dataRequest(`${table}?${selection()}&select=state,revision`);
      if (existing) return existing;
      const body = JSON.stringify({ app_id: appId, owner_id: session.user.id, state: { ...initial, stores: [], records: {} } });
      const [created] = await dataRequest(`${table}?on_conflict=app_id,owner_id&select=state,revision`, {
        method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=representation' }, body,
      });
      if (created) return created;
      const [concurrent] = await dataRequest(`${table}?${selection()}&select=state,revision`);
      if (!concurrent) throw new Error('작업공간을 불러오지 못했습니다.');
      return concurrent;
    },
    async save(state, revision) {
      await token();
      const [saved] = await dataRequest(`${table}?${selection()}&revision=eq.${revision}&select=state,revision`, {
        method: 'PATCH', headers: { Prefer: 'return=representation' },
        body: JSON.stringify({ state, revision: revision + 1 }),
      });
      if (!saved) throw saveConflict();
      return saved;
    },
  };
}
