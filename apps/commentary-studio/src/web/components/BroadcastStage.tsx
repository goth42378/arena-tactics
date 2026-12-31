import React from 'react';
import { getPixelSprite } from '@arena/art/pixelSprites';
import { getSpriteSvgRects } from '@arena/art/spriteRenderer';
import type {
  AiMoodFace,
  DialogueLine,
  MatchIntelligenceDossier,
  RoundIntelligence,
  SpeakerRole,
  StageCombatPairingData,
  StageRoundVisualData,
  StudioBroadcastScript,
  StudioRoundScript,
} from '../../shared/types';
import { BroadcastCanvas } from './BroadcastCanvas';

const MOOD_EMOJI: Record<AiMoodFace, string> = {
  smug: '😎',
  sweat: '😅',
  shock: '😱',
  broken: '💀',
  greedy: '🤑',
  clown: '🤡',
  fire: '🔥',
  crown: '👑',
};

interface Props {
  dossier: MatchIntelligenceDossier;
  script: StudioBroadcastScript;
  roundIntel: RoundIntelligence | null;
  roundVisual: StageRoundVisualData | null;
  roundScript: StudioRoundScript | null;
  activeLine: DialogueLine | null;
  stageTimeMs: number;
  combatTimeSec: number;
  cameraSeatId: string | null;
  onSelectSeat?: (playerId: string) => void;
  aspect?: '16:9' | '9:16';
  coverMode?: boolean;
  showDanmaku?: boolean;
  showWinProb?: boolean;
  showHosts?: boolean;
  hideHtmlSubtitles?: boolean;
}

const PixelHeroBadge: React.FC<{ championId: string; size?: number }> = ({ championId, size = 76 }) => {
  const { key, def } = getPixelSprite(championId);
  const rects = getSpriteSvgRects(key, def);
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${def.width} ${def.height}`}
      style={{ imageRendering: 'pixelated', filter: 'drop-shadow(0 6px 14px rgba(0,0,0,0.75))' }}
    >
      {rects.map((r, i) => (
        <rect key={i} x={r.x} y={r.y} width={r.w} height={1} fill={r.fill} />
      ))}
    </svg>
  );
};

const HostAvatarDeskItem: React.FC<{
  role: SpeakerRole;
  name: string;
  title: string;
  glyph: string;
  accentColor: string;
  speaking: boolean;
  stageTimeMs: number;
}> = ({ name, title, glyph, accentColor, speaking, stageTimeMs }) => {
  const phase = (stageTimeMs / 110) % 10;
  const heights = speaking
    ? [
        4 + Math.abs(Math.sin(phase * 1.1)) * 12,
        4 + Math.abs(Math.sin(phase * 1.7 + 1.2)) * 12,
        4 + Math.abs(Math.sin(phase * 2.3 + 2.4)) * 12,
        4 + Math.abs(Math.sin(phase * 1.4 + 3.1)) * 12,
      ]
    : [3, 4, 3, 3];

  return (
    <div
      className={`host-badge ${speaking ? 'speaking' : ''}`}
      style={{ ['--host-color' as string]: accentColor }}
    >
      <div className="host-avatar" style={{ background: accentColor }}>
        {glyph}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.15 }}>
        <span style={{ fontSize: 12.5, fontWeight: 700, color: speaking ? '#fff' : '#cbd5e1' }}>
          {name}
        </span>
        <span style={{ fontSize: 10, color: '#8a96ab' }}>{title}</span>
      </div>
      <div className="wave-bars">
        {heights.map((h, i) => (
          <span key={i} className="wave-bar" style={{ height: `${Math.round(h)}px` }} />
        ))}
      </div>
    </div>
  );
};

export const BroadcastStage: React.FC<Props> = ({
  dossier,
  script,
  roundIntel,
  roundVisual,
  roundScript,
  activeLine,
  stageTimeMs,
  combatTimeSec,
  cameraSeatId,
  onSelectSeat,
  aspect = '16:9',
  coverMode = false,
  showDanmaku = true,
  showWinProb = true,
  showHosts = true,
  hideHtmlSubtitles = false,
}) => {
  const beat = activeLine?.beat;
  const isIntroCard = !coverMode && beat === 'opening_monologue';
  const isAwardsCard = !coverMode && (beat === 'awards' || beat === 'closing_monologue');

  // Resolve active combat pairing based on Smart Director or manual cameraSeatId override
  let activePairing: StageCombatPairingData | null = null;
  if (roundVisual && roundVisual.pairings.length > 0) {
    if (cameraSeatId) {
      activePairing =
        roundVisual.pairings.find(
          (p) => p.team0PlayerId === cameraSeatId || p.team1PlayerId === cameraSeatId
        ) ?? roundVisual.pairings[roundVisual.spotlightPairingIndex] ?? roundVisual.pairings[0];
    } else {
      activePairing = roundVisual.pairings[roundVisual.spotlightPairingIndex] ?? roundVisual.pairings[0];
    }
  }

  const sp = roundIntel?.spotlight;
  const p0Standing = roundIntel?.standings.find(
    (s) => s.playerId === (activePairing?.team0PlayerId ?? sp?.focusPlayerId)
  );
  const p1Standing = roundIntel?.standings.find(
    (s) => s.playerId === (activePairing?.team1PlayerId ?? sp?.opponentPlayerId)
  );

  const leftProbRaw = p0Standing?.winProb ?? sp?.focusWinProbBefore ?? 50;
  const rightProbRaw = p1Standing?.winProb ?? sp?.opponentWinProbBefore ?? 50;
  const probSum = Math.max(1, leftProbRaw + rightProbRaw);
  const leftBarPct = Math.max(12, Math.min(88, Math.round((leftProbRaw / probSum) * 100)));

  // Deterministic scrolling danmaku positions driven purely by stageTimeMs (deduplicated!)
  const danmakuPool = [
    ...new Set([...(activeLine?.danmakuBurst ?? []), ...(roundScript?.danmaku ?? [])]),
  ].slice(0, 4);

  // Pick champion & runner-up hero sprites for the Cover Poster
  const champCarryId =
    dossier.rounds[dossier.rounds.length - 1]?.standings.find(
      (s) => s.playerId === dossier.champion.playerId
    )?.carryChampionId || 'zhanwang';
  const ruCarryId =
    dossier.runnerUp
      ? dossier.rounds[dossier.rounds.length - 1]?.standings.find(
          (s) => s.playerId === dossier.runnerUp?.playerId
        )?.carryChampionId || 'xingzhu'
      : 'minghuang';

  return (
    <div className={`broadcast-stage ${aspect === '9:16' ? 'aspect-9x16' : 'aspect-16x9'}`}>
      {/* === COVER THUMBNAIL POSTER (captured directly as cover.png!) === */}
      {coverMode && (
        <div className="cinematic-overlay">
          <div className="cover-badge">《弈境：封神西游》· AI 电子斗蛐蛐演播室</div>
          <h1 className="cover-headline">{script.coverHeadline}</h1>
          <p className="cover-tagline">{script.coverTagline}</p>
          <div style={{ display: 'flex', alignItems: 'center', gap: 36, margin: '8px 0 24px' }}>
            <div style={{ textAlign: 'center' }}>
              <PixelHeroBadge championId={champCarryId} size={aspect === '9:16' ? 112 : 96} />
              <div style={{ color: '#e6b450', fontWeight: 800, fontSize: 16, marginTop: 6 }}>
                👑 {dossier.champion.name}
              </div>
              <div style={{ color: '#cbd5e1', fontSize: 12 }}>{dossier.champion.finalComp}</div>
            </div>
            <div
              className="serif"
              style={{ fontSize: 38, fontWeight: 900, color: '#e5534b', textShadow: '0 0 24px rgba(229,83,75,0.65)' }}
            >
              VS
            </div>
            {dossier.runnerUp && (
              <div style={{ textAlign: 'center' }}>
                <PixelHeroBadge championId={ruCarryId} size={aspect === '9:16' ? 112 : 96} />
                <div style={{ color: '#2dd4bf', fontWeight: 800, fontSize: 16, marginTop: 6 }}>
                  🥈 {dossier.runnerUp.name}
                </div>
                <div style={{ color: '#cbd5e1', fontSize: 12 }}>{dossier.runnerUp.finalComp}</div>
              </div>
            )}
          </div>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', justifyContent: 'center' }}>
            <span className="onair-pill">{dossier.totalRounds} 回合死斗</span>
            <span className="onair-pill" style={{ borderColor: '#e6b450', color: '#fceec7' }}>
              {script.hostMode === 'duo'
                ? `双人解说：${script.hosts.hostA.displayName} × ${script.hosts.hostB.displayName}`
                : `解说：${script.hosts.hostA.displayName}`}
            </span>
          </div>
        </div>
      )}

      {/* === OPENING TITLE CARD === */}
      {isIntroCard && (
        <div className="cinematic-overlay">
          <div className="cover-badge">封神演武台 · 实况开幕</div>
          <h2 className="cover-headline" style={{ fontSize: aspect === '9:16' ? 34 : 42 }}>
            {script.matchTitle}
          </h2>
          <p className="cover-tagline" style={{ fontSize: 15, color: '#a7b1c2', marginBottom: 18 }}>
            {script.subtitle}
          </p>
          <div style={{ maxWidth: 780, textAlign: 'left', display: 'grid', gap: 8 }}>
            {dossier.storyArcs.slice(0, 4).map((arc, idx) => (
              <div
                key={idx}
                style={{
                  background: 'rgba(19, 26, 38, 0.85)',
                  border: '1px solid rgba(230, 180, 80, 0.25)',
                  borderRadius: 8,
                  padding: '8px 14px',
                  fontSize: 13.5,
                }}
              >
                <strong style={{ color: '#e6b450' }}>{arc.title}</strong>
                <span style={{ color: '#cbd5e1', marginLeft: 8 }}>{arc.summary}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* === AWARDS & CLOSING CEREMONY === */}
      {isAwardsCard && (
        <div className="cinematic-overlay">
          <div className="cover-badge">
            {beat === 'awards' ? '🏆 封神大典 · 趣味荣誉颁奖' : '👑 本局圆满收官'}
          </div>
          <h2 className="cover-headline" style={{ fontSize: aspect === '9:16' ? 32 : 40, marginBottom: 6 }}>
            恭喜 {dossier.champion.name} 封神登顶！
          </h2>
          <div style={{ color: '#cbd5e1', fontSize: 14, marginBottom: 10 }}>
            冠军阵容：{dossier.champion.finalComp} · 核心 {dossier.champion.finalCarry}（
            {dossier.champion.totalWins}胜{dossier.champion.totalLosses}负）
          </div>
          <div className="awards-grid">
            {dossier.awards.slice(0, 4).map((aw) => (
              <div key={aw.id} className="award-card">
                <div style={{ fontSize: 15, fontWeight: 800, color: '#e6b450', marginBottom: 4 }}>
                  {aw.icon} {aw.title}
                </div>
                <div style={{ fontSize: 13.5, fontWeight: 700, color: '#2dd4bf', marginBottom: 4 }}>
                  得主：{aw.winnerName}
                </div>
                <div style={{ fontSize: 12, color: '#cbd5e1', lineHeight: 1.45 }}>{aw.roast}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* === TOP BROADCAST HEADER === */}
      <div className="stage-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span className="onair-pill">
            <span className="onair-dot" />
            ON AIR
          </span>
          <span
            className="mono"
            style={{
              background: 'rgba(230, 180, 80, 0.14)',
              border: '1px solid rgba(230, 180, 80, 0.4)',
              padding: '3px 9px',
              borderRadius: 6,
              fontSize: 12,
              fontWeight: 700,
              color: '#f3ce7a',
            }}
          >
            {roundIntel?.roundKey ?? '开场'}
          </span>
          {roundScript?.chapterTitle && aspect === '16:9' && (
            <span style={{ fontSize: 12, color: '#a7b1c2', maxWidth: 210, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {roundScript.chapterTitle}
            </span>
          )}
        </div>

        {/* Center Matchup + Win Probability Tug-of-War */}
        {roundIntel && roundIntel.roundType !== 'auction' && activePairing && (
          <div className="matchup-banner">
            <div className="matchup-side">
              <span className="matchup-name" style={{ color: '#fca5a5' }}>
                {activePairing.team0Name}
                {p0Standing ? ` (${p0Standing.hp}血)` : ''}
              </span>
              <span className="matchup-comp">{p0Standing?.compLabel ?? ''}</span>
            </div>

            {showWinProb && !activePairing.isPve ? (
              <div className="winprob-track" title="动态夺冠胜率对比">
                <div className="winprob-left" style={{ width: `${leftBarPct}%` }} />
                <div className="winprob-right" />
                <div className="winprob-labels mono">
                  <span>{leftBarPct}%</span>
                  <span>{100 - leftBarPct}%</span>
                </div>
              </div>
            ) : (
              <span className="serif" style={{ color: '#e6b450', fontWeight: 800 }}>
                VS
              </span>
            )}

            <div className="matchup-side right">
              <span className="matchup-name" style={{ color: '#5eead4' }}>
                {activePairing.team1Name}
                {p1Standing ? ` (${p1Standing.hp}血)` : ''}
              </span>
              <span className="matchup-comp">
                {activePairing.isPve ? '天庭野怪' : p1Standing?.compLabel ?? ''}
              </span>
            </div>
          </div>
        )}

        <div className="mono" style={{ fontSize: 11.5, color: '#a7b1c2' }}>
          热度 <strong style={{ color: '#e6b450' }}>{roundIntel?.dramaScore ?? 80}</strong>
        </div>
      </div>

      {/* === MAIN STAGE GRID (8-SEAT RAIL + HEX ARENA CANVAS) === */}
      <div className="stage-main-grid">
        <div className="standings-rail">
          {(roundIntel?.standings ?? []).map((seat, idx) => {
            const isFocused =
              activePairing &&
              (seat.playerId === activePairing.team0PlayerId ||
                seat.playerId === activePairing.team1PlayerId);
            const hpPct = Math.max(0, Math.min(100, seat.hpAfter));
            const hpColor =
              hpPct > 50 ? '#34d399' : hpPct > 20 ? '#f59e0b' : '#ef4444';
            return (
              <div
                key={seat.playerId}
                className={`seat-card ${isFocused ? 'focused' : ''} ${!seat.aliveAfter ? 'dead' : ''}`}
                onClick={() => onSelectSeat?.(seat.playerId)}
                title={`点击切镜观战 ${seat.name}（${seat.compLabel}）`}
              >
                <span className="mono" style={{ fontSize: 11, color: '#e6b450', width: 16 }}>
                  #{idx + 1}
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      fontSize: 11.5,
                      fontWeight: 700,
                    }}
                  >
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {isFocused ? '🎥 ' : ''}
                      {seat.name}
                    </span>
                    <span className="mono" style={{ fontSize: 11, color: hpColor }}>
                      {seat.aliveAfter ? `${seat.hpAfter}` : '出局'}
                    </span>
                  </div>
                  <div className="seat-hp-bar">
                    <div className="seat-hp-fill" style={{ width: `${hpPct}%`, background: hpColor }} />
                  </div>
                  {aspect === '16:9' && (
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: 9.5,
                        color: '#8a96ab',
                        marginTop: 2,
                      }}
                    >
                      <span>Lv.{seat.level} · {seat.gold}g</span>
                      <span>
                        {MOOD_EMOJI[seat.moodFace]} {seat.winProb > 0 ? `${Math.round(seat.winProb)}%` : ''}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="canvas-viewport">
          <BroadcastCanvas
            pairing={roundVisual?.roundType === 'auction' ? null : activePairing}
            auctionResult={roundVisual?.roundType === 'auction' ? roundVisual.auctionResult : null}
            roundKey={roundIntel?.roundKey ?? '1-1'}
            combatTimeSec={combatTimeSec}
            nameByPlayerId={dossier.nameByPlayerId}
          />

          {/* Floating Key Moment Callout Card */}
          {roundScript?.calloutCard && !isIntroCard && !isAwardsCard && (
            <div className={`callout-toast tone-${roundScript.calloutCard.tone}`}>
              <span style={{ fontSize: 22 }}>{roundScript.calloutCard.icon}</span>
              <div>
                <div style={{ fontSize: 13, fontWeight: 800, color: '#f3efe6' }}>
                  {roundScript.calloutCard.title}
                </div>
                <div style={{ fontSize: 11.5, color: '#cbd5e1' }}>
                  {roundScript.calloutCard.subtitle}
                </div>
              </div>
            </div>
          )}

          {/* Deterministic Scrolling Danmaku Layer */}
          {showDanmaku && !isIntroCard && !isAwardsCard && danmakuPool.length > 0 && (
            <div className="danmaku-layer">
              {danmakuPool.map((text, idx) => {
                const cycleMs = 8200 + idx * 1100;
                const progress = ((stageTimeMs + idx * 2100) % cycleMs) / cycleMs;
                const leftPct = 104 - progress * 145;
                const topPct = 6 + (idx % 3) * 30;
                return (
                  <div
                    key={`${idx}-${text}`}
                    className="danmaku-item"
                    style={{
                      left: `${leftPct}%`,
                      top: `${topPct}%`,
                      color: idx % 3 === 0 ? '#fef08a' : idx % 3 === 1 ? '#ffffff' : '#99f6e4',
                    }}
                  >
                    {text}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* === BOTTOM DUAL-HOST VIRTUAL STUDIO DESK & LIVE SUBTITLES === */}
      {(showHosts || !hideHtmlSubtitles) && !coverMode && (
        <div className="host-desk">
          {showHosts && (
            <HostAvatarDeskItem
              role="hostA"
              name={script.hosts.hostA.displayName}
              title={script.hosts.hostA.title}
              glyph={script.hosts.hostA.avatarGlyph}
              accentColor={script.hosts.hostA.accentColor}
              speaking={activeLine?.speaker === 'hostA'}
              stageTimeMs={stageTimeMs}
            />
          )}

          {!hideHtmlSubtitles ? (
            <div className="subtitle-pill">
              {activeLine ? (
                <>
                  <strong
                    style={{
                      color:
                        activeLine.speaker === 'hostB'
                          ? script.hosts.hostB.accentColor
                          : activeLine.speaker === 'announcer'
                          ? script.hosts.announcer.accentColor
                          : script.hosts.hostA.accentColor,
                      marginRight: 8,
                    }}
                  >
                    [{activeLine.speakerName}]
                  </strong>
                  <span>{activeLine.text}</span>
                </>
              ) : (
                <span style={{ color: '#8a96ab' }}>点击下方播放键启动演播室实况解说</span>
              )}
            </div>
          ) : (
            <div style={{ flex: 1 }} />
          )}

          {showHosts && script.hostMode === 'duo' && (
            <HostAvatarDeskItem
              role="hostB"
              name={script.hosts.hostB.displayName}
              title={script.hosts.hostB.title}
              glyph={script.hosts.hostB.avatarGlyph}
              accentColor={script.hosts.hostB.accentColor}
              speaking={activeLine?.speaker === 'hostB'}
              stageTimeMs={stageTimeMs}
            />
          )}
        </div>
      )}
    </div>
  );
};
