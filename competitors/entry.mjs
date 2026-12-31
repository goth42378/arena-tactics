// Copy outside the repository. Implement your own synchronous decisions.
// Implements ArenaBot from packages/ai-sdk/src/types.ts.
// 必填正式策略名称 meta.name（2-24字，禁止使用 AI-01/guest1/p0 等纯编号），解说与排行榜将直接称呼此名。
export default {
  meta:{id:'qingyun_sample',code:'QINGYUN',name:'青云示例',style:'基础',description:'接入测试策略',version:'1.0',accentColor:'#37b4da'},
  chooseAugment(obs,rng){return obs.self.pendingAugmentChoices[0]},
  chooseAuctionBid(obs,rng){return {lotIndex:null,amount:0}},
  planRound(runner,rng){
    const me=()=>runner.getObservation().self
    while(runner.actionsRemaining()>0 && me().board.length<me().level){
      const u=me().bench[0]
      if(!u){
        const slot=me().shop.find(x=>!x.purchased && x.championId && x.cost<=me().gold)
        if(!slot || !runner.act({type:'BUY_SHOP',slotIndex:slot.slotIndex}).ok)break
        continue
      }
      const cell=Array.from({length:28},(_,i)=>({row:Math.floor(i/7),col:i%7}))
        .find(c=>!me().board.some(b=>b.row===c.row && b.col===c.col))
      if(!cell || !runner.act({type:'MOVE_TO_BOARD',instanceId:u.instanceId,...cell}).ok)break
    }
  }
}
