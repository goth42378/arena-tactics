// ArenaBot v1: explicit projection at the referee boundary, including nested records.
const fields=(obj,names)=>Object.fromEntries(names.split(' ').filter(k=>Object.hasOwn(obj,k)).map(k=>[k,obj[k]]))
const unit=u=>({
  ...fields(u,'instanceId championId star location row col benchSlot'),
  items:[...u.items],
  ...(u.growth?{growth:fields(u.growth,'kind progress bonusValue maxBonus sourceLog')}:{})
})
const lot=x=>fields(x,'lotIndex id kind refId name description rarity reservePrice amount')
const common=p=>({
  ...fields(p,'playerId seatIndex name hp alive gold level winStreak lossStreak merchantCargo'),
  board:p.board.map(unit),augments:[...p.augments],activeTraits:{...p.activeTraits},
  constructChoice:fields(p.constructChoice,'type row col')
})
export function viewV1(o){
  const p=o.self, pick=p.pendingMerchantPick, last=o.lastAuctionResult
  return {
    ...fields(o,'gameVersion rulesVersion matchId stage roundInStage roundKey roundIndex phase roundType mode planningActionsLeft'),
    self:{
      ...common(p),...fields(p,'xp xpToNext shopLocked expectedInterest maxInterest refreshCost roundsWithoutRoll'),
      bench:p.bench.map(unit),itemsInventory:[...p.itemsInventory],
      shop:p.shop.map(s=>fields(s,'slotIndex championId cost purchased')),
      pendingAugmentChoices:p.pendingAugmentChoices?.slice()??null,
      pendingMerchantPick:pick?{...fields(pick,'tier kind'),options:[...pick.options]}:null
    },
    opponents:o.opponents.map(q=>({
      ...common(q),...fields(q,'isHuman botId placement benchCount'),
      benchPreview:q.benchPreview.map(u=>fields(u,'championId star')),recentResults:[...q.recentResults]
    })),
    visiblePoolCounts:{...o.visiblePoolCounts},
    auctionLots:o.auctionLots?.map(lot)??null,
    auctionVouchers:o.auctionVouchers?{...o.auctionVouchers}:null,
    lastAuctionResult:last?{
      ...fields(last,'roundKey stage'),vouchersByPlayer:{...last.vouchersByPlayer},
      allBids:last.allBids.map(b=>fields(b,'playerId playerName lotIndex amount')),
      lots:last.lots.map(r=>({
        ...fields(r,'lotIndex winnerId winnerName winningBid paidPrice voucherUsed cashPaid secondHighestBid tiedWinnerCount tieBreakReason unsold'),
        lot:lot(r.lot),bids:r.bids.map(b=>fields(b,'playerId playerName amount hp'))
      }))
    }:null
  }
}

const NUMERIC_ONLY_NAME = /^(?:ai|bot|guest|player|seat|p|agent|test|demo|unnamed)?[-_\s#]*\d+$/i

export function isValidBotName(name){
  if(typeof name!=='string')return false
  const trimmed=name.trim()
  if(trimmed.length<2||trimmed.length>24)return false
  if(NUMERIC_ONLY_NAME.test(trimmed))return false
  return true
}

export function checkBot(bot){
  const required=['chooseAugment','chooseAuctionBid','planRound']
  for(const key of ['id','code','name','style','description','version','accentColor']){
    if(typeof bot?.meta?.[key]!=='string'||!bot.meta[key].trim())throw Error('ArenaBot v1: missing meta.'+key)
  }
  if(!isValidBotName(bot.meta.name)){
    throw Error(`ArenaBot v1: meta.name "${bot.meta.name}" must be a real strategy name (2-24 chars, not a numeric code like AI-01/guest1/p0)`)
  }
  for(const key of [...required,'chooseMechanicalConstruct','chooseTradeReward']){
    if(!required.includes(key)&&bot[key]===undefined)continue
    if(typeof bot[key]!=='function'||bot[key].constructor.name!=='Function')
      throw Error('ArenaBot v1: expected synchronous '+key)
  }
}

// Single authoritative ArenaBot v1 action schema & sanitizer shared by judge.mjs and balanceAudit.ts.
// Rebuilds typed actions cleanly; never echoes arbitrary entrant fields into MatchEngine.
export const ACTION_SCHEMA={
  BUY_SHOP:'slotIndex',REFRESH_SHOP:'',TOGGLE_LOCK_SHOP:'',BUY_XP:'',
  SELL_UNIT:'instanceId',MOVE_TO_BOARD:'instanceId row col',MOVE_TO_BENCH:'instanceId benchSlot',
  SWAP_UNITS:'instanceIdA instanceIdB',EQUIP_ITEM:'itemIndex targetInstanceId',
  COMBINE_ITEMS:'itemIndexA itemIndexB',USE_CONSUMABLE:'itemIndex targetInstanceId',
  SET_CONSTRUCT:'constructType row col',REDEEM_MERCHANT:'tier choiceId'
}

export function cleanAction(a){
  if(typeof a?.type!=='string'||!Object.hasOwn(ACTION_SCHEMA,a.type))return null
  const out={type:a.type}
  for(const k of ACTION_SCHEMA[a.type].split(' ').filter(Boolean)){
    const v=a[k]
    if(v===undefined && ['benchSlot','choiceId'].includes(k))continue
    if(k==='constructType'){
      if(!['heavy_bastion','auto_turret','energy_nexus'].includes(v))return null
    } else if(/id/i.test(k)){
      if(typeof v!=='string'||v.length>160)return null
    } else if(!Number.isSafeInteger(v)||v<0||v>1000)return null
    out[k]=v
  }
  return out
}

export function validateAugmentReply(obs,msg){
  const id=msg?.augmentId
  if(typeof id!=='string'||!obs?.self?.pendingAugmentChoices?.includes(id))return null
  return {type:'CHOOSE_AUGMENT',augmentId:id}
}

export function validateAuctionBidReply(obs,playerId,msg){
  const lotIndex=msg?.lotIndex
  const amount=msg?.amount
  const lotsLen=obs?.auctionLots?.length??0
  const maxSpend=(obs?.self?.gold??0)+(obs?.auctionVouchers?.[playerId]??0)
  const validLot=lotIndex===null||(Number.isSafeInteger(lotIndex)&&lotIndex>=0&&lotIndex<lotsLen)
  if(!validLot||!Number.isSafeInteger(amount)||amount<0||amount>maxSpend)return null
  return {type:'SUBMIT_AUCTION_BID',lotIndex,amount}
}
