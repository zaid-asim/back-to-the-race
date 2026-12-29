/**
 * Upgraded Tactical Basin Radar Minimap:
 * - Main ~6.8 km Grand Circuit + cross-basin Dirt Shortcuts
 * - Stealth Bush hideout pockets (soft olive green dots)
 * - Pit / Repair / Coin-Shop Service Bays (cyan squares)
 * - Sector-4 Detention Prison Compound + glowing Amber/Green Escape Ring!
 * - Spotted Police (flashing red/blue), Spotted Runners (yellow), fading LKP ghost ring
 * - Hidden stealth runners vanish off Police minimap completely!
 */
export function renderMinimap(ctx, track, {
  playerX,
  playerZ,
  playerYaw,
  playerRole = 'runner',
  rivals = [],
  police = [],
  nitroBottles = [],
  escapeActive = false,
  radarSweepActive = false,
  radarJamActive = false,
  time = 0,
}) {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  const cx = W * 0.5;
  const cy = H * 0.58;
  const scale = 0.14; // shows broad basin context cleanly!

  ctx.clearRect(0, 0, W, H);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(playerYaw);

  const toX = (wx) => -(wx - playerX) * scale;
  const toY = (wz) => -(wz - playerZ) * scale;

  // Dirt shortcuts (subtle ochre dashed paths)
  if (track.dirtCurves) {
    ctx.strokeStyle = 'rgba(204, 166, 108, 0.48)';
    ctx.lineWidth = 3.2;
    ctx.setLineDash([4, 3]);
    track.dirtCurves.forEach((dc) => {
      ctx.beginPath();
      for (let i = 0; i <= 18; i++) {
        const p = dc.getPointAt(i / 18);
        if (i === 0) ctx.moveTo(toX(p.x), toY(p.z));
        else ctx.lineTo(toX(p.x), toY(p.z));
      }
      ctx.stroke();
    });
    ctx.setLineDash([]);
  }

  // Grand Circuit main ribbon
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.lineWidth = 5.2;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 0; i < track.samples.length; i += 4) {
    const s = track.samples[i];
    if (i === 0) ctx.moveTo(toX(s.point.x), toY(s.point.z));
    else ctx.lineTo(toX(s.point.x), toY(s.point.z));
  }
  ctx.closePath();
  ctx.stroke();

  // Stealth Bush pockets (green dots so Runners can plan hideouts!)
  if (track.stealthBushes) {
    ctx.fillStyle = 'rgba(84, 196, 98, 0.52)';
    for (const b of track.stealthBushes) {
      ctx.beginPath();
      ctx.arc(toX(b.x), toY(b.z), 2.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Pit / Service Bays (cyan squares)
  if (track.serviceBays) {
    ctx.fillStyle = '#00e5ff';
    for (const bay of track.serviceBays) {
      ctx.fillRect(toX(bay.x) - 3, toY(bay.z) - 3, 6, 6);
    }
  }

  // Sector-4 Prison Compound & Escape Alarm Ring!
  if (track.prison) {
    const px = toX(track.prison.center.x);
    const pz = toY(track.prison.center.z);
    const ex = toX(track.prison.escapeZonePos.x);
    const ez = toY(track.prison.escapeZonePos.z);
    const pulse = escapeActive ? (0.5 + 0.5 * Math.sin(time * 16)) : 0;
    ctx.strokeStyle = escapeActive
      ? (pulse > 0.5 ? '#20ff88' : '#ff3344')
      : 'rgba(255, 166, 26, 0.85)';
    ctx.lineWidth = escapeActive ? 2.6 : 1.6;
    ctx.beginPath();
    ctx.arc(ex, ez, 4.5 + pulse * 4.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255, 148, 24, 0.45)';
    ctx.fillRect(px - 4, pz - 4, 8, 8);
  }

  // Sparse Cyan Nitro Bottles
  ctx.fillStyle = '#14c8ff';
  for (const nb of nitroBottles) {
    if (!nb.active) continue;
    ctx.beginPath();
    ctx.arc(toX(nb.mesh.position.x), toY(nb.mesh.position.z), 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Runners (hidden in bushes / smoke vanish off Police minimap unless Radar Sweep is active!)
  for (const r of rivals) {
    if (r.jailed) continue;
    if (playerRole === 'police') {
      if (radarJamActive) continue;
      if (r.smokeDecoyTimer > 0 && Math.hypot(r.pos.x - playerX, r.pos.z - playerZ) > 14) continue;
      if (r.inBush && !radarSweepActive && Math.hypot(r.pos.x - playerX, r.pos.z - playerZ) > 14) continue;
    }
    ctx.fillStyle = r.inBush ? '#42ff88' : '#ffd426';
    ctx.beginPath();
    ctx.arc(toX(r.pos.x), toY(r.pos.z), 3.6, 0, Math.PI * 2);
    ctx.fill();
  }

  // Police Interceptors (flashing red/blue + LKP ring if searching!)
  const strobeRed = Math.sin(time * 16) > 0;
  for (const cop of police) {
    if (cop.lkp && playerRole === 'police') {
      ctx.strokeStyle = 'rgba(255, 160, 40, 0.7)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(toX(cop.lkp.x), toY(cop.lkp.z), 5.5, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = cop.frozenTimer > 0 ? '#84eeff' : (strobeRed ? '#ff2440' : '#1e90ff');
    ctx.beginPath();
    ctx.arc(toX(cop.pos.x), toY(cop.pos.z), 4.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  ctx.restore();

  // Signature Player Chevron Badge (blue/red if Police, hot-pink if Runner!)
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = playerRole === 'police' ? '#1878ff' : '#ff1f6b';
  ctx.beginPath();
  ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(0, -5.2);
  ctx.lineTo(4.6, 3.6);
  ctx.lineTo(0, 1.4);
  ctx.lineTo(-4.6, 3.6);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}
