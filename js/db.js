/* 로컬 저장소 (IndexedDB 단일 원본)
 * 루틴 템플릿(RoutineTemplate)과 실제 수행 기록(WorkoutSession)을 분리한다.
 *  - routines         : 템플릿. 운동 시작 시점에 종목/목표세트/휴식을 세션으로 "복사"한다.
 *  - sessions         : 세션 헤더 (IN_PROGRESS | COMPLETED | DISCARDED)
 *  - sessionExercises : 세션에 복사된 종목 (순서·휴식·대체 이력)
 *  - loggedSets       : 세트 단위 기록. 입력/체크할 때 그 세트 레코드만 저장한다.
 * 인덱스
 *  sessionExercises : bySession  [sessionId, orderIndex]
 *  loggedSets       : bySE       [sessionExerciseId, setIndex]   (세트 읽기)
 *                     byExercise [exerciseId, historyAt]         (직전 기록 조회)
 * historyAt은 "운동 전체를 완료"할 때, 완료 세트가 있는 종목의 세트에만 찍는다.
 */
(function () {
  const DB_NAME = 'p2n2';
  const DB_VERSION = 1;
  let dbPromise = null;

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function (e) {
        const db = req.result;
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'k' });
        if (!db.objectStoreNames.contains('exercises')) db.createObjectStore('exercises', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('memos')) db.createObjectStore('memos', { keyPath: 'exerciseId' });
        if (!db.objectStoreNames.contains('routines')) db.createObjectStore('routines', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('sessions')) {
          const s = db.createObjectStore('sessions', { keyPath: 'id' });
          s.createIndex('byStatus', 'status');
          s.createIndex('byStartedAt', 'startedAt');
        }
        if (!db.objectStoreNames.contains('sessionExercises')) {
          const se = db.createObjectStore('sessionExercises', { keyPath: 'id' });
          se.createIndex('bySession', ['sessionId', 'orderIndex']);
        }
        if (!db.objectStoreNames.contains('loggedSets')) {
          const ls = db.createObjectStore('loggedSets', { keyPath: 'id' });
          ls.createIndex('bySE', ['sessionExerciseId', 'setIndex']);
          ls.createIndex('byExercise', ['exerciseId', 'historyAt']);
        }
        if (!db.objectStoreNames.contains('bodyWeights')) {
          db.createObjectStore('bodyWeights', { keyPath: 'date' });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
      req.onblocked = function () { reject(new Error('IndexedDB blocked')); };
    });
    return dbPromise;
  }

  function uid(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  function tx(stores, mode) {
    return open().then(function (db) {
      return db.transaction(stores, mode || 'readonly');
    });
  }

  function reqAsPromise(request) {
    return new Promise(function (resolve, reject) {
      request.onsuccess = function () { resolve(request.result); };
      request.onerror = function () { reject(request.error); };
    });
  }

  function getAll(store, query, indexName) {
    return tx([store]).then(function (t) {
      const src = indexName ? t.objectStore(store).index(indexName) : t.objectStore(store);
      return reqAsPromise(src.getAll(query));
    });
  }

  function get(store, key) {
    return tx([store]).then(function (t) {
      return reqAsPromise(t.objectStore(store).get(key));
    });
  }

  function put(store, value) {
    return tx([store], 'readwrite').then(function (t) {
      const os = t.objectStore(store);
      os.put(value);
      return new Promise(function (resolve, reject) {
        t.oncomplete = function () { resolve(value); };
        t.onerror = function () { reject(t.error); };
        t.onabort = function () { reject(t.error); };
      });
    });
  }

  function del(store, key) {
    return tx([store], 'readwrite').then(function (t) {
      t.objectStore(store).delete(key);
      return new Promise(function (resolve, reject) {
        t.oncomplete = function () { resolve(true); };
        t.onerror = function () { reject(t.error); };
      });
    });
  }

  /* ---------- meta ---------- */
  const Meta = {
    get: function (k, fallback) {
      return get('meta', k).then(function (r) { return r ? r.v : fallback; });
    },
    set: function (k, v) { return put('meta', { k: k, v: v }); },
  };

  /* ---------- 종목 ---------- */
  const Exercises = {
    all: function () { return getAll('exercises'); },
    get: function (id) { return get('exercises', id); },
    put: function (ex) { return put('exercises', ex); },
    seed: function (list) {
      return tx(['exercises'], 'readwrite').then(function (t) {
        const os = t.objectStore('exercises');
        list.forEach(function (ex) { os.put(ex); });
        return new Promise(function (resolve, reject) {
          t.oncomplete = function () { resolve(list.length); };
          t.onerror = function () { reject(t.error); };
        });
      });
    },
  };

  /* ---------- 종목 고정 메모 ---------- */
  const Memos = {
    all: function () { return getAll('memos'); },
    get: function (exerciseId) { return get('memos', exerciseId); },
    set: function (exerciseId, note) {
      if (!note) return del('memos', exerciseId);
      return put('memos', { exerciseId: exerciseId, pinnedNote: note, updatedAt: Date.now() });
    },
  };

  /* ---------- 루틴 템플릿 ---------- */
  const Routines = {
    all: function () {
      return getAll('routines').then(function (rows) {
        rows.sort(function (a, b) { return (a.orderIndex || 0) - (b.orderIndex || 0); });
        return rows;
      });
    },
    get: function (id) { return get('routines', id); },
    save: function (routine) {
      if (!routine.id) routine.id = uid('rt');
      routine.updatedAt = Date.now();
      return put('routines', routine);
    },
    remove: function (id) { return del('routines', id); },
  };

  /* ---------- 세션 ---------- */
  const Sessions = {
    create: function (header, exercisePlan) {
      const sessionId = header.id || uid('ws');
      const now = Date.now();
      const session = {
        id: sessionId,
        routineId: header.routineId || null,
        routineTitle: header.routineTitle || '',
        title: header.title || '자유 운동',
        startedAt: header.startedAt || now,
        endedAt: null,
        status: 'IN_PROGRESS',
        note: '',
        totalVolumeKg: 0,
        totalSets: 0,
        restEndsAt: null,
        restSec: 0,
        restSE: null,
        updatedAt: now,
      };
      const ses = exercisePlan.map(function (plan, i) {
        return {
          id: uid('se'),
          sessionId: sessionId,
          exerciseId: plan.exerciseId,
          primaryMuscle: plan.primaryMuscle || null,
          orderIndex: i,
          restSec: plan.restSec || 90,
          targetSets: plan.targetSets || 3,
          targetRepMin: plan.targetRepMin || 8,
          targetRepMax: plan.targetRepMax || 12,
          replacedFrom: null,
          note: plan.note || '',
        };
      });
      return tx(['sessions', 'sessionExercises'], 'readwrite').then(function (t) {
        t.objectStore('sessions').put(session);
        const seStore = t.objectStore('sessionExercises');
        ses.forEach(function (se) { seStore.put(se); });
        return new Promise(function (resolve, reject) {
          t.oncomplete = function () { resolve({ session: session, exercises: ses }); };
          t.onerror = function () { reject(t.error); };
        });
      }).then(function (r) {
        return Meta.set('activeSessionId', sessionId).then(function () { return r; });
      });
    },

    get: function (id) { return get('sessions', id); },
    all: function () { return getAll('sessions'); },
    put: function (s) { s.updatedAt = Date.now(); return put('sessions', s); },
    active: function () {
      return Meta.get('activeSessionId', null).then(function (id) {
        if (!id) return null;
        return Sessions.get(id).then(function (s) {
          if (s && s.status === 'IN_PROGRESS') return s;
          return Meta.set('activeSessionId', null).then(function () { return null; });
        });
      });
    },
    completed: function () {
      return getAll('sessions').then(function (rows) {
        return rows.filter(function (s) { return s.status === 'COMPLETED'; })
          .sort(function (a, b) { return b.startedAt - a.startedAt; });
      });
    },
    exercises: function (sessionId) {
      return tx(['sessionExercises']).then(function (t) {
        return reqAsPromise(t.objectStore('sessionExercises').index('bySession').getAll(IDBKeyRange.bound([sessionId, -Infinity], [sessionId, Infinity])));
      }).then(function (rows) {
        rows.sort(function (a, b) { return a.orderIndex - b.orderIndex; });
        return rows;
      });
    },
    putExercise: function (se) { return put('sessionExercises', se); },
    /* 순서 변경: 바뀐 종목 레코드들을 한 트랜잭션에 저장한다. */
    putExercises: function (list) {
      const now = Date.now();
      return tx(['sessionExercises'], 'readwrite').then(function (t) {
        const os = t.objectStore('sessionExercises');
        list.forEach(function (se) { se.updatedAt = now; os.put(se); });
        return new Promise(function (resolve, reject) {
          t.oncomplete = function () { resolve(list.length); };
          t.onerror = function () { reject(t.error); };
          t.onabort = function () { reject(t.error); };
        });
      });
    },
    /* 세션 전체를 바꾸지 않고 필요한 필드만 갱신 */
    patch: function (sessionId, patch) {
      return tx(['sessions'], 'readwrite').then(function (t) {
        const os = t.objectStore('sessions');
        return reqAsPromise(os.get(sessionId)).then(function (s) {
          if (!s) throw new Error('session not found');
          Object.assign(s, patch, { updatedAt: Date.now() });
          os.put(s);
          return new Promise(function (resolve, reject) {
            t.oncomplete = function () { resolve(s); };
            t.onerror = function () { reject(t.error); };
          });
        });
      });
    },
  };

  /* ---------- 세트 ---------- */
  const Sets = {
    forSessionExercise: function (seId) {
      return tx(['loggedSets']).then(function (t) {
        return reqAsPromise(t.objectStore('loggedSets').index('bySE').getAll(IDBKeyRange.bound([seId, -Infinity], [seId, Infinity])));
      }).then(function (rows) {
        rows.sort(function (a, b) { return a.setIndex - b.setIndex; });
        return rows;
      });
    },
    forSession: function (sessionId) {
      return getAll('loggedSets').then(function (rows) {
        return rows.filter(function (r) { return r.sessionId === sessionId; });
      });
    },
    upsert: function (set) {
      if (!set.id) set.id = uid('ls');
      set.updatedAt = Date.now();
      return put('loggedSets', set);
    },
    /* 세트 완료: 세트 완료 + 휴식 종료 시각(restEndsAt)을 한 트랜잭션에 묶는다. */
    complete: function (setId, restSec, seId, sessionId) {
      const completedAt = Date.now();
      const restEndsAt = restSec > 0 ? completedAt + restSec * 1000 : null;
      return tx(['loggedSets', 'sessions'], 'readwrite').then(function (t) {
        const setStore = t.objectStore('loggedSets');
        const sesStore = t.objectStore('sessions');
        return reqAsPromise(setStore.get(setId)).then(function (set) {
          if (!set) throw new Error('set not found');
          const patch = { isCompleted: true, completedAt: completedAt, updatedAt: completedAt };
          Object.assign(set, patch);
          setStore.put(set);
          return reqAsPromise(sesStore.get(sessionId)).then(function (session) {
            if (!session) throw new Error('session not found');
            session.restSec = restSec;
            session.restEndsAt = restEndsAt;
            session.restSE = seId;
            session.updatedAt = completedAt;
            sesStore.put(session);
            return new Promise(function (resolve, reject) {
              t.oncomplete = function () {
                resolve({ set: set, restEndsAt: restEndsAt, session: session });
              };
              t.onerror = function () { reject(t.error); };
            });
          });
        });
      }).then(function (res) {
        // 저장 성공 확인(읽기 검증) 후에 UI가 체크/타이머를 확정한다.
        return get('loggedSets', setId).then(function (check) {
          if (!check || !check.isCompleted) throw new Error('set verify failed');
          return res;
        });
      });
    },
    /* 완료 취소: 타이머는 다시 시작하지 않는다. */
    uncomplete: function (setId) {
      return tx(['loggedSets'], 'readwrite').then(function (t) {
        const os = t.objectStore('loggedSets');
        return reqAsPromise(os.get(setId)).then(function (set) {
          if (!set) throw new Error('set not found');
          set.isCompleted = false;
          set.completedAt = null;
          os.put(set);
          return new Promise(function (resolve, reject) {
            t.oncomplete = function () { resolve(set); };
            t.onerror = function () { reject(t.error); };
          });
        });
      });
    },
    remove: function (id) { return del('loggedSets', id); },

    /* 완료된 운동의 세트 전체 (1RM 추이·PR 계산용). historyAt이 찍힌 세트만 = 완료 일지에 남은 세트. */
    historyAll: function () {
      return getAll('loggedSets').then(function (rows) {
        return rows.filter(function (r) { return r.isCompleted && r.historyAt; });
      });
    },

    /* 직전 기록: 같은 종목의 가장 최근 "완료된" 기록을 세트 번호별로 돌려준다.
     * excludeSessionId: 지금 보고 있는 세션(방금 끝낸 운동)은 "이전 기록"에서 빼느다. */
    previousBySetIndex: function (exerciseId, excludeSessionId) {
      return tx(['loggedSets']).then(function (t) {
        const idx = t.objectStore('loggedSets').index('byExercise');
        const range = IDBKeyRange.bound([exerciseId, 0], [exerciseId, Number.MAX_SAFE_INTEGER]);
        const out = [];
        return new Promise(function (resolve, reject) {
          const cur = idx.openCursor(range, 'prev');
          let historyAt = null;
          cur.onsuccess = function () {
            const c = cur.result;
            if (!c) return resolve(out);
            const row = c.value;
            if (row.sessionId === excludeSessionId) { c.continue(); return; }
            if (!row.historyAt) { c.continue(); return; }
            if (historyAt === null) historyAt = row.historyAt;
            if (row.historyAt !== historyAt) return resolve(out);
            out.push(row);
            c.continue();
          };
          cur.onerror = function () { reject(cur.error); };
        });
      });
    },
  };

  /* ---------- 체중 ---------- */
  const BodyWeights = {
    all: function () { return getAll('bodyWeights'); },
    set: function (date, weightKg) { return put('bodyWeights', { date: date, weightKg: weightKg }); },
  };

  /* ---------- 유지보수 ---------- */
  const Maintenance = {
    exportAll: function () {
      const stores = ['meta', 'exercises', 'memos', 'routines', 'sessions', 'sessionExercises', 'loggedSets', 'bodyWeights'];
      return Promise.all(stores.map(function (s) { return getAll(s).then(function (rows) { return [s, rows]; }); }))
        .then(function (pairs) {
          const out = { app: 'p2n2', exportedAt: new Date().toISOString(), version: DB_VERSION };
          pairs.forEach(function (p) { out[p[0]] = p[1]; });
          return out;
        });
    },
    wipe: function () {
      return open().then(function (db) {
        const stores = Array.from(db.objectStoreNames);
        const t = db.transaction(stores, 'readwrite');
        stores.forEach(function (s) { t.objectStore(s).clear(); });
        return new Promise(function (resolve, reject) {
          t.oncomplete = function () { resolve(true); };
          t.onerror = function () { reject(t.error); };
        });
      });
    },
    seedIfEmpty: function () {
      return Exercises.all().then(function (rows) {
        if (rows.length) return false;
        return Exercises.seed(window.P2.Catalog.EXERCISES).then(function () { return true; });
      });
    },
  };

  window.P2 = window.P2 || {};
  window.P2.DB = {
    open, uid, Meta, Exercises, Memos, Routines, Sessions, Sets, BodyWeights, Maintenance,
    _getAll: getAll, _put: put, _del: del, _get: get,
  };
})();
