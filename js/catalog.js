/* 종목 카탈로그 (ExerciseCatalog)
 * primaryMuscle: chest | back | shoulders | quads | hamstrings | glutes | arms | core | calves
 * region: 가슴 | 등 | 어깨 | 하체 | 팔 | 코어  (레이더 밸런스 차트 6축)
 * equipment: barbell | dumbbell | machine | cable | bodyweight | kettlebell | band
 */
(function () {
  const REGION_OF = {
    chest: 'chest',
    back: 'back',
    shoulders: 'shoulders',
    quads: 'legs',
    hamstrings: 'legs',
    glutes: 'legs',
    calves: 'legs',
    arms: 'arms',
    core: 'core',
  };

  const MUSCLE_LABEL = {
    chest: '가슴',
    back: '등',
    shoulders: '어깨',
    quads: '대퇴사두',
    hamstrings: '햄스트링',
    glutes: '둔근',
    calves: '종아리',
    arms: '팔',
    core: '코어',
  };

  const REGION_LABEL = {
    chest: '가슴',
    back: '등',
    shoulders: '어깨',
    legs: '하체',
    arms: '팔',
    core: '코어',
  };

  const EQUIP_LABEL = {
    barbell: '바벨',
    dumbbell: '덤벨',
    machine: '머신',
    cable: '케이블',
    bodyweight: '맨몸',
    kettlebell: '케틀벨',
    band: '밴드',
  };

  const RAW = [
    // 가슴
    ['bench-press', '벤치프레스', 'Bench Press', 'chest', ['arms', 'shoulders'], 'barbell'],
    ['incline-bench', '인클라인 벤치프레스', 'Incline Bench Press', 'chest', ['shoulders', 'arms'], 'barbell'],
    ['db-bench', '덤벨 벤치프레스', 'Dumbbell Bench Press', 'chest', ['arms'], 'dumbbell'],
    ['db-incline', '덤벨 인클라인 프레스', 'Dumbbell Incline Press', 'chest', ['shoulders'], 'dumbbell'],
    ['fly-machine', '펙덱 플라이', 'Pec Deck Fly', 'chest', [], 'machine'],
    ['cable-crossover', '케이블 크로스오버', 'Cable Crossover', 'chest', [], 'cable'],
    ['pushup', '푸시업', 'Push-up', 'chest', ['arms', 'core'], 'bodyweight'],
    ['dips', '딥스', 'Dips', 'chest', ['arms'], 'bodyweight'],
    // 등
    ['deadlift', '데드리프트', 'Deadlift', 'back', ['hamstrings', 'glutes'], 'barbell'],
    ['pullup', '풀업', 'Pull-up', 'back', ['arms'], 'bodyweight'],
    ['lat-pulldown', '랫풀다운', 'Lat Pulldown', 'back', ['arms'], 'cable'],
    ['barbell-row', '바벨 로우', 'Barbell Row', 'back', ['arms'], 'barbell'],
    ['db-row', '덤벨 원암 로우', 'One-arm Dumbbell Row', 'back', ['arms'], 'dumbbell'],
    ['seated-row', '시티드 로우', 'Seated Cable Row', 'back', ['arms'], 'cable'],
    ['t-bar-row', 'T바 로우', 'T-Bar Row', 'back', ['arms'], 'machine'],
    ['face-pull', '페이스 풀', 'Face Pull', 'back', ['shoulders'], 'cable'],
    ['hyperextension', '백 익스텐션', 'Back Extension', 'back', ['glutes'], 'bodyweight'],
    // 어깨
    ['ohp', '오버헤드 프레스', 'Overhead Press', 'shoulders', ['arms'], 'barbell'],
    ['db-shoulder-press', '덤벨 숄더 프레스', 'Dumbbell Shoulder Press', 'shoulders', ['arms'], 'dumbbell'],
    ['side-lateral', '사이드 레터럴 레이즈', 'Lateral Raise', 'shoulders', [], 'dumbbell'],
    ['rear-delt-fly', '리어 델트 플라이', 'Rear Delt Fly', 'shoulders', ['back'], 'machine'],
    ['front-raise', '프론트 레이즈', 'Front Raise', 'shoulders', [], 'dumbbell'],
    ['upright-row', '업라이트 로우', 'Upright Row', 'shoulders', ['back'], 'cable'],
    // 하체
    ['squat', '백 스쿼트', 'Back Squat', 'quads', ['glutes', 'core'], 'barbell'],
    ['front-squat', '프론트 스쿼트', 'Front Squat', 'quads', ['core'], 'barbell'],
    ['leg-press', '레그 프레스', 'Leg Press', 'quads', ['glutes'], 'machine'],
    ['lunge', '런지', 'Lunge', 'quads', ['glutes'], 'dumbbell'],
    ['leg-extension', '레그 익스텐션', 'Leg Extension', 'quads', [], 'machine'],
    ['rdl', '루마니안 데드리프트', 'Romanian Deadlift', 'hamstrings', ['glutes', 'back'], 'barbell'],
    ['leg-curl', '레그 컬', 'Leg Curl', 'hamstrings', [], 'machine'],
    ['hip-thrust', '힙 쓰러스트', 'Hip Thrust', 'glutes', ['hamstrings'], 'barbell'],
    ['bulgarian-split', '불가리안 스플릿 스쿼트', 'Bulgarian Split Squat', 'glutes', ['quads'], 'dumbbell'],
    ['calf-raise', '카프 레이즈', 'Calf Raise', 'calves', [], 'machine'],
    ['seated-calf', '시티드 카프 레이즈', 'Seated Calf Raise', 'calves', [], 'machine'],
    // 팔
    ['barbell-curl', '바벨 컬', 'Barbell Curl', 'arms', [], 'barbell'],
    ['db-curl', '덤벨 컬', 'Dumbbell Curl', 'arms', [], 'dumbbell'],
    ['hammer-curl', '해머 컬', 'Hammer Curl', 'arms', [], 'dumbbell'],
    ['preacher-curl', '프리처 컬', 'Preacher Curl', 'arms', [], 'machine'],
    ['cable-curl', '케이블 컬', 'Cable Curl', 'arms', [], 'cable'],
    ['triceps-pushdown', '트라이셉스 푸시다운', 'Triceps Pushdown', 'arms', [], 'cable'],
    ['skull-crusher', '스컬 크러셔', 'Skull Crusher', 'arms', [], 'barbell'],
    ['overhead-extension', '오버헤드 트라이셉스 익스텐션', 'Overhead Triceps Extension', 'arms', [], 'dumbbell'],
    ['close-grip-bench', '클로즈 그립 벤치프레스', 'Close-grip Bench', 'arms', ['chest'], 'barbell'],
    // 코어
    ['plank', '플랭크', 'Plank', 'core', [], 'bodyweight'],
    ['hanging-leg-raise', '행잉 레그 레이즈', 'Hanging Leg Raise', 'core', [], 'bodyweight'],
    ['cable-crunch', '케이블 크런치', 'Cable Crunch', 'core', [], 'cable'],
    ['ab-wheel', 'AB 휠', 'Ab Wheel Rollout', 'core', [], 'bodyweight'],
    ['russian-twist', '러시안 트위스트', 'Russian Twist', 'core', [], 'kettlebell'],
    ['side-plank', '사이드 플랭크', 'Side Plank', 'core', [], 'bodyweight'],
  ];

  const EXERCISES = RAW.map(function (r) {
    return {
      id: r[0],
      name: r[1],
      nameEn: r[2],
      primaryMuscle: r[3],
      secondaryMuscles: r[4],
      region: REGION_OF[r[3]],
      equipment: r[5],
      isCustom: false,
      guideUrl: '',
    };
  });

  // 기본 루틴 샘플 (첫 실행 시 사용자가 불러올 수 있음)
  const DEFAULT_ROUTINES = [
    {
      title: '3분할 · 가슴/어깨/삼두',
      exercises: [
        { exerciseId: 'bench-press', targetSets: 4, targetRepMin: 6, targetRepMax: 8, restSec: 120 },
        { exerciseId: 'db-incline', targetSets: 3, targetRepMin: 8, targetRepMax: 10, restSec: 90 },
        { exerciseId: 'side-lateral', targetSets: 3, targetRepMin: 12, targetRepMax: 15, restSec: 60 },
        { exerciseId: 'triceps-pushdown', targetSets: 3, targetRepMin: 10, targetRepMax: 12, restSec: 60 },
      ],
    },
    {
      title: '3분할 · 등/이두',
      exercises: [
        { exerciseId: 'pullup', targetSets: 4, targetRepMin: 5, targetRepMax: 8, restSec: 120 },
        { exerciseId: 'barbell-row', targetSets: 4, targetRepMin: 6, targetRepMax: 8, restSec: 120 },
        { exerciseId: 'lat-pulldown', targetSets: 3, targetRepMin: 10, targetRepMax: 12, restSec: 90 },
        { exerciseId: 'barbell-curl', targetSets: 3, targetRepMin: 8, targetRepMax: 12, restSec: 60 },
      ],
    },
    {
      title: '3분할 · 하체/코어',
      exercises: [
        { exerciseId: 'squat', targetSets: 5, targetRepMin: 5, targetRepMax: 5, restSec: 180 },
        { exerciseId: 'rdl', targetSets: 3, targetRepMin: 8, targetRepMax: 10, restSec: 120 },
        { exerciseId: 'leg-press', targetSets: 3, targetRepMin: 10, targetRepMax: 12, restSec: 90 },
        { exerciseId: 'cable-crunch', targetSets: 3, targetRepMin: 12, targetRepMax: 15, restSec: 60 },
      ],
    },
  ];

  window.P2 = window.P2 || {};
  window.P2.Catalog = {
    EXERCISES,
    DEFAULT_ROUTINES,
    MUSCLE_LABEL,
    REGION_LABEL,
    EQUIP_LABEL,
    REGIONS: ['chest', 'back', 'shoulders', 'legs', 'arms', 'core'],
    regionOf: function (m) { return REGION_OF[m] || 'core'; },
  };
})();
