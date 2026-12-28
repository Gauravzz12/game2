import { useState } from 'react'
import {
  ARTIFACT_DEFS,
  FUSION_RECIPES,
  HERO_DEFS,
  RARITIES,
} from '../game/config.js'
import {
  canCraftRecipe,
  equipArtifact,
  findMergePairs,
  fuseRecipe,
  getHeroStats,
  mergeHeroes,
} from '../game/meta.js'
import { playSfx } from '../game/audio.js'
import {
  ARTIFACT_FALLBACK_ICON,
  HERO_FALLBACK_ICON,
  getHeroPortraitUrl,
} from './portraitUrls.js'

export default function SquadModal({ save, onSaveChange, onClose }) {
  const [tab, setTab] = useState('heroes') // heroes | merge | fusions
  const [feedback, setFeedback] = useState(null)

  const mergePairs = findMergePairs(save)
  const readyMerges = mergePairs.filter((p) => p.canAfford).length
  const fusionStates = FUSION_RECIPES.map((r) => ({
    recipe: r,
    check: canCraftRecipe(save, r.id),
  }))
  const readyFusions = fusionStates.filter((f) => f.check.ok).length

  const artifactOwner = {}
  for (const h of save.roster) {
    if (h.artifactId) artifactOwner[h.artifactId] = h.uid
  }

  function handleEquip(artifactId, heroUid, currentlyEquipped) {
    const res = equipArtifact(save, currentlyEquipped ? null : artifactId, heroUid)
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.reason })
      return
    }
    onSaveChange(res.save)
    playSfx('click', save.settings)
    const artName = ARTIFACT_DEFS[artifactId]?.name || 'Artifact'
    setFeedback({
      type: 'ok',
      text: currentlyEquipped ? `Unequipped ${artName}.` : `Equipped ${artName}!`,
    })
  }

  function handleMerge(pair) {
    const res = mergeHeroes(save, pair.heroA.uid, pair.heroB.uid)
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.reason })
      return
    }
    onSaveChange(res.save)
    playSfx('merge', save.settings)
    const name = HERO_DEFS[pair.id]?.name || pair.id
    setFeedback({ type: 'ok', text: `Merged ${name} to ★${res.hero.rank}!` })
  }

  function handleFuse(recipeId) {
    const res = fuseRecipe(save, recipeId)
    if (!res.ok) {
      setFeedback({ type: 'error', text: res.reason })
      return
    }
    onSaveChange(res.save)
    playSfx('summon_rare', save.settings)
    const resultName = HERO_DEFS[res.hero.id]?.name || res.hero.id
    setFeedback({ type: 'ok', text: `Forged ${resultName}!` })
  }

  return (
    <div className="modal-backdrop" onClick={onClose} onPointerDown={(e) => e.stopPropagation()}>
      <div
        className="modal-frame modal-wide"
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Squad, Merge and Fusions"
      >
        <div className="modal-parchment">
          <div className="modal-header">
            <h2 className="modal-title">⚔ Squad ({save.roster.length})</h2>
            <div className="modal-header-right">
              <span className="parch-pill">🪙 <strong>{save.gold}</strong></span>
              <button
                type="button"
                className="btn btn-red modal-close"
                onClick={onClose}
                aria-label="Close"
              >
                ✕
              </button>
            </div>
          </div>

          <div className="modal-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'heroes'}
              className={`tab-btn${tab === 'heroes' ? ' active' : ''}`}
              onClick={() => setTab('heroes')}
            >
              Heroes ({save.roster.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'merge'}
              className={`tab-btn${tab === 'merge' ? ' active' : ''}`}
              onClick={() => setTab('merge')}
            >
              Merge ★ ({mergePairs.length})
              {readyMerges > 0 && <span className="notif-dot" />}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'fusions'}
              className={`tab-btn${tab === 'fusions' ? ' active' : ''}`}
              onClick={() => setTab('fusions')}
            >
              Fusions ({FUSION_RECIPES.length})
              {readyFusions > 0 && <span className="notif-dot" />}
            </button>
          </div>

          <div className="modal-body">
            {feedback && (
              <div className={`modal-toast${feedback.type === 'error' ? ' error' : ''}`}>
                {feedback.text}
              </div>
            )}

            {tab === 'heroes' && (
              <div className="squad-grid">
                {save.roster.map((hero) => {
                  const stats = getHeroStats(save, hero)
                  if (!stats) return null
                  const url = getHeroPortraitUrl(hero.id)
                  const stars = '★'.repeat(Math.max(1, hero.rank || 1))

                  return (
                    <div key={hero.uid} className={`squad-card ${stats.rarity}`}>
                      <div className="squad-card-head">
                        <div className="portrait-md">
                          {url ? (
                            <img src={url} alt={stats.name} className="pixelated" />
                          ) : (
                            <span aria-hidden="true">{HERO_FALLBACK_ICON[hero.id] || '🛡️'}</span>
                          )}
                        </div>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                            <strong style={{ fontSize: 14 }}>{stats.name}</strong>
                            <span style={{ color: '#b87904', fontWeight: 900, fontSize: 12 }}>{stars}</span>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginTop: 2, flexWrap: 'wrap' }}>
                            <span className={`rarity-pill ${stats.rarity}`}>
                              {RARITIES[stats.rarity].label}
                            </span>
                            <span className="stat-chip">{stats.role}</span>
                            <span className="stat-chip">⚡{stats.supply}</span>
                          </div>
                        </div>
                      </div>

                      <div className="stat-row">
                        <span className="stat-chip">❤ {stats.maxHp}</span>
                        <span className="stat-chip">⚔ {stats.dmg}</span>
                        <span className="stat-chip">DPS {stats.dps}</span>
                        <span className="stat-chip">⏱ {stats.woundedCooldown}s</span>
                      </div>

                      <p className="ability-text">{stats.abilityDesc}</p>

                      {save.artifacts.length > 0 && (
                        <div className="artifact-row">
                          <span style={{ fontSize: 10, fontWeight: 900, color: 'var(--ink-muted)' }}>
                            Relic:
                          </span>
                          {save.artifacts.map((artId) => {
                            const art = ARTIFACT_DEFS[artId]
                            if (!art) return null
                            const isMine = hero.artifactId === artId
                            const ownerUid = artifactOwner[artId]
                            const takenOther = ownerUid && ownerUid !== hero.uid
                            return (
                              <button
                                key={artId}
                                type="button"
                                className={`artifact-chip${isMine ? ' equipped' : takenOther ? ' taken' : ''}`}
                                onClick={() => handleEquip(artId, hero.uid, isMine)}
                                title={`${art.name}: ${art.desc}${takenOther ? ' (equipped elsewhere — tap to move here)' : ''}`}
                              >
                                {ARTIFACT_FALLBACK_ICON[artId] || '✨'} {art.name.split(' ')[0]}
                              </button>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}

            {tab === 'merge' && (
              <div className="merge-list">
                {mergePairs.length === 0 ? (
                  <p className="modal-note" style={{ textAlign: 'center' }}>
                    No duplicate heroes of the same rank ready to merge yet. Summon more heroes at the Portal!
                  </p>
                ) : (
                  [...mergePairs]
                    .sort((a, b) => Number(b.canAfford) - Number(a.canAfford))
                    .map((pair) => {
                      const def = HERO_DEFS[pair.id]
                      const url = getHeroPortraitUrl(pair.id)
                      return (
                        <div
                          key={`${pair.heroA.uid}_${pair.heroB.uid}`}
                          className={`row-card${pair.canAfford ? ' highlight' : ''}`}
                        >
                          <div className="fusion-eq">
                            <div className="portrait-sm">
                              {url ? (
                                <img src={url} alt={def.name} className="pixelated" />
                              ) : (
                                <span aria-hidden="true">{HERO_FALLBACK_ICON[def.id] || '🛡️'}</span>
                              )}
                            </div>
                            <div>
                              <strong style={{ display: 'block', fontSize: 14 }}>
                                {def.name} (2× ★{pair.rank})
                              </strong>
                              <span style={{ fontSize: 12, color: 'var(--ink-muted)', fontWeight: 700 }}>
                                Upgrades to ★{pair.rank + 1} · Keep equipped relics
                              </span>
                            </div>
                          </div>
                          <button
                            type="button"
                            className="btn btn-gold"
                            disabled={!pair.canAfford}
                            onClick={() => handleMerge(pair)}
                          >
                            ★ Merge (🪙 {pair.cost})
                          </button>
                        </div>
                      )
                    })
                )}
              </div>
            )}

            {tab === 'fusions' && (
              <div className="fusion-list">
                {fusionStates.map(({ recipe, check }) => {
                  const resDef = HERO_DEFS[recipe.result]
                  const resUrl = getHeroPortraitUrl(recipe.result)
                  const missingCopy = [...check.missingIngredients]

                  return (
                    <div
                      key={recipe.id}
                      className={`row-card${check.ok ? ' highlight' : ''}`}
                    >
                      <div className="fusion-eq">
                        {recipe.ingredients.map((ingId, idx) => {
                          const ingDef = HERO_DEFS[ingId]
                          const ingUrl = getHeroPortraitUrl(ingId)
                          const missIdx = missingCopy.indexOf(ingId)
                          const isMissing = missIdx !== -1
                          if (isMissing) missingCopy.splice(missIdx, 1)

                          return (
                            <div key={`${recipe.id}_${idx}`} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <div className={`ing-box${isMissing ? ' missing' : ''}`}>
                                <div className="portrait-sm">
                                  {ingUrl ? (
                                    <img src={ingUrl} alt={ingDef.name} className="pixelated" />
                                  ) : (
                                    <span aria-hidden="true">{HERO_FALLBACK_ICON[ingId] || '🛡️'}</span>
                                  )}
                                </div>
                                <span>{isMissing ? '✕ ' : '✓ '}{ingDef.name}</span>
                              </div>
                              {idx === 0 && <strong style={{ fontSize: 16 }}>+</strong>}
                            </div>
                          )
                        })}
                        <strong style={{ fontSize: 16 }}>→</strong>
                        <div className="ing-box">
                          <div className="portrait-sm" style={{ borderColor: RARITIES[resDef.rarity].border }}>
                            {resUrl ? (
                              <img src={resUrl} alt={resDef.name} className="pixelated" />
                            ) : (
                              <span aria-hidden="true">{HERO_FALLBACK_ICON[resDef.id] || '✨'}</span>
                            )}
                          </div>
                          <span>{resDef.name}</span>
                        </div>
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4 }}>
                        <span className={`rarity-pill ${resDef.rarity}`}>
                          {RARITIES[resDef.rarity].label}
                        </span>
                        <button
                          type="button"
                          className="btn btn-green"
                          disabled={!check.ok}
                          onClick={() => handleFuse(recipe.id)}
                          title={check.reason || recipe.desc}
                        >
                          Fuse! (🪙 {recipe.cost})
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
