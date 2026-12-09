/*
  과학 갤러리 데이터
  - 소재의 원본은 '갤러리 소재 목록.md'예요. 여기는 화면에 보이는 내용만 담아요.
  - 카드를 완성하면 page에 카드 파일 경로를 적어요. page가 null이면 '준비 중'으로 보여요.
  - 아직 고치는 중인 카드는 beta: true를 붙이면 '시험판'으로 보여요.
  - 관을 열려면 open을 true로 바꿔요.
*/
window.GALLERY = {
  fields: [
    { id: 'chem',  name: '화학' },
    { id: 'phys',  name: '물리' },
    { id: 'bio',   name: '생명' },
    { id: 'earth', name: '지구' },
    { id: 'space', name: '천체' }
  ],

  // 수학 주제 태그. 이 순서대로 거르기 버튼이 놓여요.
  mathTags: ['무리수', '유리수', '정수비', '주기', '제곱수', '삼각비', '피보나치 수', '대칭'],

  halls: [
    { no: 1, short: '유리수와 무리수', name: '유리수와 무리수가 그리는 무늬',
      math: '비율이 정수비면 무늬가 반복되거나 공명하고, 무리수면 영원히 겹치지 않아요.', open: true },
    { no: 2, short: '프랙탈', name: '프랙탈: 부분이 전체를 닮는다',
      math: '1.26차원처럼 소수로 된 차원(프랙탈 차원)', open: false },
    { no: 3, short: '정상파', name: '정상파: 갇힌 파동은 정해진 모양만 가진다',
      math: '마디 수는 언제나 정수예요(양자화).', open: false },
    { no: 4, short: '무작위가 만드는 질서', name: '무작위가 만드는 질서',
      math: '확률과 통계', open: false },
    { no: 5, short: '스스로 생기는 무늬', name: '스스로 생기는 무늬',
      math: '되먹임, 미분방정식, 카오스', open: false },
    { no: 6, short: '대칭과 세기', name: '대칭과 세기',
      math: '오일러 공식, 대칭, 경우의 수', open: false }
  ],

  cards: [
    { id: '1-1', hall: 1, title: '준결정', fields: ['chem'], math: ['무리수', '피보나치 수', '삼각비', '대칭'],
      line: '반복되지 않는데도 질서가 있는 결정이에요. 격자 방향을 늘려 가며 언제 반복이 멈추는지 찾아봐요.',
      thumb: 'quasicrystal', page: 'cards/1-1-quasicrystal.html', beta: true },
    { id: '1-2', hall: 1, title: '수소 스펙트럼', fields: ['chem', 'space'], math: ['제곱수', '유리수'],
      line: '수소가 내는 빛은 왜 몇 가닥의 선뿐일까요? 에너지 준위의 1/n² 규칙 하나로 선의 자리를 그려요.',
      thumb: 'spectrum', page: null },
    { id: '1-3', hall: 1, title: '해바라기 황금각', fields: ['bio'], math: ['무리수', '피보나치 수'],
      line: '씨앗을 137.5°씩 돌려 놓으면 빈틈없이 채워져요. 각도를 조금만 바꾸면 어떻게 될까요?',
      thumb: 'phyllotaxis', page: 'cards/1-3-sunflower.html', beta: true },
    { id: '1-4', hall: 1, title: '금성의 오각 장미', fields: ['space'], math: ['정수비', '피보나치 수', '대칭'],
      line: '지구와 금성을 잇는 선을 8년 동안 그리면 꽃잎 5장이 피어요. 비밀은 공전 주기의 비, 약 13 : 8이에요.',
      thumb: 'venus', page: null },
    { id: '1-5', hall: 1, title: '커크우드 간극', fields: ['space'], math: ['정수비', '주기'],
      line: '소행성대에는 텅 빈 길이 있어요. 목성과 공전 주기가 3 : 1, 5 : 2, 2 : 1처럼 정수비가 되는 자리예요.',
      thumb: 'kirkwood', page: null },
    { id: '1-6', hall: 1, title: '진자 파동', fields: ['phys'], math: ['정수비', '주기'],
      line: '길이가 조금씩 다른 진자들이 흩어졌다가 다시 한 줄로 모여요. 언제 다시 모일까요?',
      thumb: 'pendulum', page: null }
  ]
};
