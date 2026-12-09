const brand = `<a class="brand" href="#welcome"><img class="brand-mark" src="./safebiz-mark.svg" alt="" width="34" height="34">세이프비즈</a>`;
const arrow = '<span aria-hidden="true">↗</span>';
const cta = (label, path, primary = false) =>
  `<a href="${path}" class="button${primary ? ' primary' : ''}">${label}${primary ? arrow : ''}</a>`;

const features = [
  { visual: 'records', label: '월별 자료', title: '매장 숫자를 한곳에', description: '카드·현금·배달 매출과 식재료비, 인건비 등 매달 나가는 비용을 정리하세요.',
    preview: `<div class="feature-mini"><div><span>카드 매출</span><strong>720,000원</strong></div>
      <div><span>식재료비</span><strong>411,000원</strong></div></div>` },
  { visual: 'report', label: '경영 리포트', title: '얼마가 남는지 한눈에', description: '남는 돈과 본전 매출을 확인하고, 경영 리포트에서 어떤 지표를 살펴봐야 할지 파악하세요.',
    preview: `<div class="feature-mini report-mini"><span>본전 매출</span><strong>334,507원</strong>
      <div class="mini-progress"><span></span></div></div>` },
  { visual: 'actions', label: '액션플랜', title: '이번 달에 할 일까지', description: '매장 지표와 고민에 맞는 액션을 추천받고, 해볼 일을 골라 진행 상황을 체크하세요.',
    preview: `<div class="feature-mini"><div><span class="mini-check">✓</span><strong>주요 식재료 단가 확인</strong></div>
      <div><span class="mini-check unchecked"></span><strong>거래처별 견적 비교</strong></div></div>` },
];

const plans = [
  { name: '테스트 기간', price: '무료', description: '우리 매장 자료로 세이프비즈를 먼저 써보세요.', available: true,
    includes: ['월간 경영 리포트', '매장 맞춤 액션 추천', '문의·건의'] },
  { name: '베이직', price: '가격 준비 중', description: '매달 경영을 진단하고 실행할 일을 관리할 수 있어요.', featured: true,
    includes: ['월간 경영 리포트', '내 액션 관리', '경영 재진단'] },
  { name: '함께하기', price: '가격 준비 중', description: '담당자와 함께 매장 운영과 액션 진행 상황을 점검할 수 있어요.',
    includes: ['베이직 기능 포함', '주간 액션 체크', '담당자 상담'] },
];

function pricing(start, needsAccount) {
  return `<section id="landing-plans" class="landing-pricing landing-shell" aria-labelledby="pricing-title" tabindex="-1">
    <header class="features-heading"><h2 id="pricing-title">우리 매장에 맞는 요금제</h2>
      <p>테스트 기간에는 무료로 이용할 수 있어요. 유료 요금제는 준비 중입니다.</p></header>
    <div class="pricing-grid">${plans.map(({ name, price, description, includes, featured, available }) => `
      <article class="pricing-card${featured ? ' pricing-featured' : ''}">
        <h3>${name}</h3>
        <p class="pricing-price">${price}</p>
        <p class="pricing-description">${description}</p>
        <div class="pricing-action">${available ? cta(needsAccount ? '무료로 시작하기' : '작업공간 열기', start, true) :
          '<button type="button" disabled>구독 신청 준비 중</button>'}</div>
        <ul role="list">${includes.map(item => `<li><span aria-hidden="true">✓</span>${item}</li>`).join('')}</ul>
      </article>`).join('')}</div>
  </section>`;
}

function reportPreview() {
  return `<div class="preview-stage" aria-hidden="true">
    <div class="preview-window">
      <div class="preview-windowbar"><span class="preview-dots"><i></i><i></i><i></i></span><span>세이프비즈 작업공간</span><span class="preview-month">2026년 10월</span></div>
      <div class="preview-body">
        <div class="preview-sidebar"><strong>세이프한식당</strong><span>매장 홈</span><span>월별 자료</span><span class="preview-active">경영 리포트</span><span>내 액션</span></div>
        <div class="preview-content">
          <div class="preview-heading"><div><span>세이프한식당</span><strong>10월 경영 리포트</strong></div><span class="preview-example">예시 리포트</span></div>
          <div class="preview-metrics">
            <div><span>매출</span><strong>1,000,000원</strong></div>
            <div><span>확인된 비용</span><strong>622,000원</strong></div>
            <div><span>남는 돈</span><strong>378,000원</strong></div>
          </div>
          <div class="preview-chart"><strong>월별 매출 흐름</strong><div class="preview-bars">
            ${['5월', '6월', '7월', '8월', '9월', '10월'].map((month, i) =>
              `<div><i style="--bar-size:${[49, 68, 55, 72, 89, 89][i]}%"></i><span>${month}</span></div>`).join('')}
          </div></div>
        </div>
      </div>
    </div>
    <div class="preview-note"><span class="note-icon">✓</span><div><strong>이번 달 추천 액션</strong><span>주요 식재료 단가를 점검해 보세요.</span></div></div>
  </div>`;
}

export function landing({ start, needsAccount }) {
  const startLabel = needsAccount ? '우리 매장 시작하기' : '작업공간 열기';
  return `<header class="landing-header"><div class="landing-shell landing-nav">
      ${brand}
      <nav aria-label="서비스 메뉴"><a href="#welcome/features">서비스 소개</a><a href="#sample">샘플 리포트</a><a href="#welcome/plans">요금제</a></nav>
      <div class="landing-entry">${needsAccount ? '<a href="#login">로그인</a>' : ''}${cta(needsAccount ? '시작하기' : startLabel, start, true)}</div>
    </div></header>
    <section class="landing-hero landing-shell" aria-labelledby="landing-title">
      <p class="landing-kicker">소상공인을 위한 월간 경영 리포트</p>
      <h1 id="landing-title">우리 가게의 한 달,<br><span>숫자에서 다음 행동으로.</span></h1>
      <p class="landing-intro">매출과 비용을 정리하고, 얼마나 남았는지 확인하세요.<br>우리 매장에 맞는 이번 달의 액션까지 세이프비즈에서.</p>
      <div class="landing-actions">${cta(startLabel, start, true)}${cta('샘플 리포트 보기', '#sample')}</div>
      ${reportPreview()}
    </section>
    <section id="landing-features" class="landing-features landing-shell" aria-labelledby="features-title" tabindex="-1">
      <div class="features-heading"><h2 id="features-title">매장의 한 달을 정리하는 법</h2>
        <p>기록하고, 진단하고, 실행하세요.</p></div>
      <div class="features-grid">${features.map(({ visual, label, title, description, preview }) =>
        `<article class="feature-card"><div class="feature-visual ${visual}-visual" aria-hidden="true">${preview}</div>
          <div class="feature-copy"><p>${label}</p><h3>${title}</h3><p>${description}</p></div></article>`).join('')}</div>
    </section>
    ${pricing(start, needsAccount)}
    <section class="landing-next landing-shell" aria-labelledby="next-title"><div class="next-panel">
      <h2 id="next-title">이번 달 우리 매장,<br>어디부터 살펴볼까요?</h2>
      <div class="landing-actions">${cta(startLabel, start, true)}${cta('샘플 리포트 보기', '#sample')}</div>
    </div></section>
    <footer class="landing-footer landing-shell">${brand}<div><a href="#sample">샘플 리포트</a><a href="#welcome/plans">요금제</a></div></footer>`;
}
