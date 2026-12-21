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
    ...fields(o,'gameVersion rulesVersion matchId stage roundInStage roundKey roundIndex phase roundType'),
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

export function checkBot(bot){
  const required=['chooseAugment','chooseAuctionBid','planRound']
  for(const key of ['id','code','name','style','description','version','accentColor']){
    if(typeof bot?.meta?.[key]!=='string'||!bot.meta[key].trim())throw Error('ArenaBot v1: missing meta.'+key)
  }
  for(const key of [...required,'chooseMechanicalConstruct','chooseTradeReward']){
    if(!required.includes(key)&&bot[key]===undefined)continue
    if(typeof bot[key]!=='function'||bot[key].constructor.name!=='Function')
      throw Error('ArenaBot v1: expected synchronous '+key)
  }
}
