import { createReport } from './diagnosis.mjs';
import { withHistory } from './report-history.mjs';

const appId = 'safebiz';
// v2: demo data gained 2026-05 ~ 2026-08 and pre-issued October reports.
const localKey = 'safebiz.workspace.v2';
const sessionKey = 'safebiz.session.v1';
const signupVerifierKey = 'safebiz.signup-pkce.v1';

const round1000 = value => Math.round(value / 1000) * 1000;
const earlierMonths = ['2026-05', '2026-06', '2026-07', '2026-08'];

// Months before September move ±3~8% around the September record. 2026-09 and 2026-10 are the
// workbook's verification cases and must stay exactly as they are.
function earlierRecord(september, salesFactor, index) {
  const sales = round1000(1000000 * salesFactor);
  const scaled = {
    sales,
    transactions: Math.round(100 * (1 + (salesFactor - 1) * 0.8)),
    weekdays: september.weekdays.map(value => round1000(value * salesFactor)),
  };
  if (!Number.isFinite(september.food)) {
    // Sales-only store: the owner records sales, payments and supplier purchases but no other costs.
    return { ...scaled, suppliers: [{ name: '부산정육', amount: round1000(sales * [0.36, 0.35, 0.37, 0.36][index]) }] };
  }
  const food = round1000(sales * 0.39 * [1.01, 0.99, 0.98, 1][index]);
  return {
    ...september, ...scaled, food,
    utilities: [18000, 19000, 23000, 22000][index],
    otherVariable: round1000(sales * 0.01),
    suppliers: [{ name: '해운식자재', amount: food }],
  };
}

export function initialWorkspace(configuration) {
  const stores = [
    { id: 'safe-hansik', name: '세이프한식당', industry: '한식', area: '부산 해운대구', staff: 2, daysOpen: 26 },
    { id: 'woodong-gukbap', name: '우동 돼지국밥', industry: '한식 · 국밥', area: '부산 해운대구', staff: 3, daysOpen: 28 },
    { id: 'haeun-noodles', name: '해운국수', industry: '한식 · 국수', area: '부산 해운대구', staff: 1, daysOpen: 26 },
    { id: 'dongbaek-table', name: '동백식탁', industry: '한식', area: '부산 해운대구', staff: 2, daysOpen: 24 },
  ];
  const complete = {
    sales: 1000000, transactions: 100, food: 390000, labor: 100000,
    rent: 50000, management: 10000, utilities: 20000, advertising: 10000, otherFixed: 10000, otherVariable: 10000,
    weekdays: [95000, 99000, 100000, 101000, 110000, 116000, 107000],
    suppliers: [{ name: '해운식자재', amount: 390000 }],
  };
  const salesOnly = { sales: 1000000, transactions: 100 };
  const salesOnlyHistory = { ...salesOnly, weekdays: complete.weekdays };
  const factors = {
    'safe-hansik': [0.93, 0.96, 1.06, 1.04],
    'woodong-gukbap': [1.07, 1.05, 0.96, 1.04],
    'haeun-noodles': [0.95, 1.03, 1.07, 0.97],
    'dongbaek-table': [1.05, 0.94, 0.97, 1.03],
  };
  const earlier = (store, september) => Object.fromEntries(earlierMonths.map((month, index) =>
    [month, earlierRecord(september, factors[store][index], index)]));
  return structuredClone({
    stores, configuration, reports: [], changes: [],
    records: {
      'safe-hansik': {
        ...earlier('safe-hansik', complete),
        '2026-09': complete,
        '2026-10': { ...complete, food: 411000, otherVariable: 11000,
          suppliers: [{ name: '해운식자재', amount: 411000 }], concerns: ['G3', 'G5'] },
      },
      'woodong-gukbap': {
        ...earlier('woodong-gukbap', salesOnlyHistory),
        '2026-09': salesOnly,
        '2026-10': { sales: 840000, transactions: 90 },
      },
      'haeun-noodles': {
        ...earlier('haeun-noodles', complete),
        '2026-09': complete,
        '2026-10': { ...complete, concerns: ['G4'] },
      },
      'dongbaek-table': {
        ...earlier('dongbaek-table', complete),
        '2026-09': complete,
        '2026-10': complete,
      },
    },
  });
}

export const demoPeriod = '2026-10';

// Local demo workspace: the sample records plus each store's October report already issued.
export function demoWorkspace(configuration) {
  const workspace = initialWorkspace(configuration);
  workspace.demo = true;
  workspace.reports = workspace.stores.map(store => ({
    ...withHistory(workspace, store, createReport(workspace, store, demoPeriod)),
    // Stable ids and time so links keep working before the demo workspace is first saved.
    id: `demo-${store.id}-${demoPeriod}`, createdAt: '2026-11-04T21:00:00.000Z', publication: 'demo',
  }));
  return addDemoSamples(workspace, workspace.stores);
}

// Sample action progress for every demo store: one under way, one just chosen, one finished. The order shifts per store.
// Demo workspaces saved before these samples existed get them on load; anything the user entered is kept.
export function addDemoSamples(workspace, demoStores) {
  if (!workspace.demo) return workspace;
  workspace.actionProgress ??= [];
  demoStores.forEach((sample, index) => {
    const store = workspace.stores.find(item => item.id === sample.id);
    if (store) Object.assign(store, { ...sample, ...store });
    const reports = workspace.reports.filter(item => item.store.id === sample.id);
    const report = reports.find(item => item.id === `demo-${sample.id}-${demoPeriod}`);
    if (!report || workspace.actionProgress.some(row => reports.some(item => item.id === row.reportId))) return;
    report.matches.slice(0, 3).forEach(({ action }, i) => {
      const steps = (action.steps || []).map((_, step) => step);
      const [reaction, completed] = [['doing', steps.slice(0, Math.ceil(steps.length / 2))], ['try', []], ['doing', steps]][(i + index) % 3];
      workspace.actionProgress.push({ reportId: report.id, actionId: action.id, reaction, completed });
    });
  });
  return workspace;
}

function saveConflict() {
  return new Error('다른 창에서 자료가 변경되었습니다. 새로고침한 뒤 다시 저장해 주세요.');
}

export function localRepository(initial) {
  const read = () => JSON.parse(localStorage.getItem(localKey)) || { revision: 0, state: initial };
  return {
    load: async () => {
      const saved = read();
      return { ...saved, state: addDemoSamples(saved.state, initial.stores) };
    },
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
