/**
 * Sector-4 Detention Prison Overlay (Zero Dead Waiting!)
 * 4 crisp interactive activities while detained:
 *   1. Tune / Shop Bay (spend CR on upgrades & refills right from jail)
 *   2. Live Chase Spectator Cam (cycle camera across active Runners & Police!)
 *   3. Solo Breakout Buff Tasks (Relay Lockpick timing mini-game + Overclock pulse)
 *   4. Team Assist Tasks (Scramble Patrol Radar, Drain EMP Coils, Overcharge Ally Cryo!)
 */
export function createPrisonOverlay({
  containerEl,
  onBuyItem,
  onSpectateCycle,
  onTaskReward,
  getCredits,
  getRigCost,
  getBuffSummary,
}) {
  let activeTab = 'solo';
  let lockCursor = 0;
  let lockDir = 1;
  let lockHits = 0;
  let lockRunning = false;
  let lockRaf = 0;

  let taskCooldowns = { radar: 0, emp: 0, cryo: 0 };
  let lastTickMs = 0;

  function renderTabs() {
    if (!containerEl) return;
    containerEl.innerHTML = `
      <div class="prison-card">
        <div class="prison-head">
          <div>
            <div class="prison-kicker">SECTOR-4 DETENTION • LOCKED</div>
            <h2 class="prison-title">AWAITING <span>JAILBREAK</span></h2>
          </div>
          <div class="prison-cr">
            <strong id="pr-cr">${getCredits()} CR</strong>
            <small id="pr-buffs">${getBuffSummary()}</small>
          </div>
        </div>
        <div class="prison-tabs">
          <button type="button" data-tab="solo" class="${activeTab === 'solo' ? 'on' : ''}">SOLO BUFFS</button>
          <button type="button" data-tab="assist" class="${activeTab === 'assist' ? 'on' : ''}">HELP TEAM</button>
          <button type="button" data-tab="shop" class="${activeTab === 'shop' ? 'on' : ''}">UPGRADE BAY</button>
          <button type="button" data-tab="cam" class="${activeTab === 'cam' ? 'on' : ''}">SPECTATE</button>
        </div>
        <div id="prison-body" class="prison-body"></div>
        <div class="prison-foot">ALLIES CAN DRIVE TO THE <strong>22m GATE RING</strong> &amp; HOLD <strong>10s</strong> TO FREE YOU!</div>
      </div>
    `;

    containerEl.querySelectorAll('.prison-tabs button').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.dataset.tab;
        stopLockMini();
        renderTabs();
        renderBody();
      });
    });
    renderBody();
  }

  function stopLockMini() {
    lockRunning = false;
    if (lockRaf) cancelAnimationFrame(lockRaf);
    lockRaf = 0;
  }

  function renderBody() {
    const body = containerEl?.querySelector('#prison-body');
    if (!body) return;

    if (activeTab === 'solo') {
      body.innerHTML = `
        <div class="task-panel">
          <div class="task-title">RELAY LOCKPICK — Hit 3 Green Zones</div>
          <div class="lock-bar">
            <div class="lock-zone"></div>
            <div id="lock-needle" class="lock-needle" style="left:${lockCursor}%"></div>
          </div>
          <div class="task-row">
            <span id="lock-hits" class="task-status">${lockHits} / 3 HITS</span>
            <button id="btn-lock-hit" type="button" class="btn-primary mini-btn"><span>${lockRunning ? 'PULSE!' : 'START'}</span></button>
          </div>
          <small class="task-hint">Reward: <strong>+100% Nitro &amp; +4s EMP Shield</strong> on breakout!</small>
        </div>
      `;
      const hitBtn = body.querySelector('#btn-lock-hit');
      hitBtn?.addEventListener('click', () => {
        if (!lockRunning) {
          lockRunning = true;
          lockHits = 0;
          hitBtn.querySelector('span').textContent = 'PULSE!';
          let prevNow = performance.now();
          const step = (now) => {
            if (!lockRunning) return;
            const dt = Math.min(0.05, Math.max(0.001, (now - prevNow) / 1000));
            prevNow = now;
            lockCursor += lockDir * 118 * dt;
            if (lockCursor >= 96) { lockCursor = 96; lockDir = -1; }
            if (lockCursor <= 4) { lockCursor = 4; lockDir = 1; }
            const n = body.querySelector('#lock-needle');
            if (n) n.style.left = `${lockCursor}%`;
            lockRaf = requestAnimationFrame(step);
          };
          lockRaf = requestAnimationFrame(step);
          return;
        }
        if (lockCursor >= 38 && lockCursor <= 62) {
          lockHits += 1;
          const st = body.querySelector('#lock-hits');
          if (st) st.textContent = `${lockHits} / 3 HITS`;
          if (lockHits >= 3) {
            stopLockMini();
            lockHits = 0;
            onTaskReward?.('solo_buff', { nitro: 1, shield: 1, cr: 40, label: 'BREAKOUT BUFF EARNED! (+40 CR)' });
            renderTabs();
          }
        } else {
          lockHits = Math.max(0, lockHits - 1);
          const st = body.querySelector('#lock-hits');
          if (st) st.textContent = `${lockHits} / 3 (MISS!)`;
        }
      });
    } else if (activeTab === 'assist') {
      body.innerHTML = `
        <div class="assist-grid">
          <button type="button" class="assist-card" data-act="radar" ${taskCooldowns.radar > 0 ? 'disabled' : ''}>
            <strong>SCRAMBLE RADAR</strong>
            <span>Hide free allies 8s (+45 CR)</span>
            <small>${taskCooldowns.radar > 0 ? `READY IN ${Math.ceil(taskCooldowns.radar)}s` : 'READY'}</small>
          </button>
          <button type="button" class="assist-card" data-act="emp" ${taskCooldowns.emp > 0 ? 'disabled' : ''}>
            <strong>DRAIN EMP COILS</strong>
            <span>+2s longer Police shock (+45 CR)</span>
            <small>${taskCooldowns.emp > 0 ? `READY IN ${Math.ceil(taskCooldowns.emp)}s` : 'READY'}</small>
          </button>
          <button type="button" class="assist-card" data-act="cryo" ${taskCooldowns.cryo > 0 ? 'disabled' : ''}>
            <strong>OVERCHARGE CRYO</strong>
            <span>Refill ally Freezers (+45 CR)</span>
            <small>${taskCooldowns.cryo > 0 ? `READY IN ${Math.ceil(taskCooldowns.cryo)}s` : 'READY'}</small>
          </button>
        </div>
      `;
      body.querySelectorAll('.assist-card').forEach((card) => {
        card.addEventListener('click', () => {
          const act = card.dataset.act;
          if (taskCooldowns[act] > 0) return;
          taskCooldowns[act] = 16;
          onTaskReward?.(act, { cr: 45 });
          renderTabs();
        });
      });
    } else if (activeTab === 'shop') {
      const rigCost = getRigCost();
      body.innerHTML = `
        <div class="assist-grid">
          <button type="button" class="assist-card" data-buy="nitro_pack">
            <strong>NITRO CANISTER</strong><span>+75% Nitro</span><small>50 CR</small>
          </button>
          <button type="button" class="assist-card" data-buy="gadget_refill">
            <strong>CRYO REFILL</strong><span>+1 Freezer Charge</span><small>65 CR</small>
          </button>
          <button type="button" class="assist-card" data-buy="emp_shield">
            <strong>EMP SHIELD</strong><span>Blocks lock 4s</span><small>80 CR</small>
          </button>
          <button type="button" class="assist-card" data-buy="rig_upgrade" ${!Number.isFinite(rigCost) ? 'disabled' : ''}>
            <strong>COIN RIG UP</strong><span>+1.5 CR/s rate</span><small>${Number.isFinite(rigCost) ? `${rigCost} CR` : 'MAX'}</small>
          </button>
        </div>
      `;
      body.querySelectorAll('[data-buy]').forEach((btn) => {
        btn.addEventListener('click', () => {
          onBuyItem?.(btn.dataset.buy);
          renderTabs();
        });
      });
    } else {
      body.innerHTML = `
        <div class="task-panel">
          <div class="task-title">LIVE CHASE CAMERA</div>
          <p class="task-hint">Cycle between active free Runners &amp; pursuing Police while waiting for a rescue!</p>
          <div class="task-row">
            <button id="btn-spec-prev" type="button" class="btn-secondary mini-btn"><span>PREV CAR</span></button>
            <button id="btn-spec-next" type="button" class="btn-primary mini-btn"><span>NEXT CAR</span></button>
          </div>
        </div>
      `;
      body.querySelector('#btn-spec-prev')?.addEventListener('click', () => onSpectateCycle?.(-1));
      body.querySelector('#btn-spec-next')?.addEventListener('click', () => onSpectateCycle?.(1));
    }
  }

  function show() {
    if (!containerEl) return;
    containerEl.classList.remove('hidden');
    renderTabs();
  }

  function hide() {
    stopLockMini();
    containerEl?.classList.add('hidden');
  }

  function reset() {
    stopLockMini();
    lockHits = 0;
    lockCursor = 0;
    taskCooldowns = { radar: 0, emp: 0, cryo: 0 };
  }

  function tick(dt) {
    let changed = false;
    for (const k of ['radar', 'emp', 'cryo']) {
      if (taskCooldowns[k] > 0) {
        taskCooldowns[k] = Math.max(0, taskCooldowns[k] - dt);
        if (taskCooldowns[k] === 0) changed = true;
      }
    }
    if (containerEl && !containerEl.classList.contains('hidden')) {
      const crEl = containerEl.querySelector('#pr-cr');
      if (crEl) crEl.textContent = `${getCredits()} CR`;
      if (changed && activeTab === 'assist') renderBody();
    }
  }

  return { show, hide, tick, reset };
}
