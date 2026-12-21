// Integration tests use only the game's public baseline. No private files or network.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {channel,match} from './judge.mjs'

function local(...args){
  return channel(spawn(process.execPath,[...process.execArgv,...args],{stdio:['pipe','pipe','ignore']}))
}
function baseline(){
  return local(fileURLToPath(new URL('worker.mjs',import.meta.url)),
    fileURLToPath(new URL('../packages/bots/src/index.ts',import.meta.url)),'BASELINE_BALANCED_BOT')
}
for(const n of [1,2,8]){
  const peers=Array.from({length:n},baseline)
  try {
    const {ranking,rejected}=await match(peers,32167,4,57861)
    assert.equal(new Set(ranking).size,8)
    assert.equal(rejected.length,n)
    for(let i=1;i<=n;i++)assert.ok(ranking.includes('guest'+i))
  } finally {peers.forEach(p=>p.close())}
}
for(const script of ['process.exit(0)',"process.stdin.once('data',()=>console.log('invalid'))",
  "process.stdin.once('data',()=>console.log('x'.repeat(8500)))"]){
  const peer=local('-e',script)
  try {await assert.rejects(peer.ask({}),/Entrant disconnected|Channel unavailable/)}
  finally {peer.close()}
}
console.log('PASS: 1/2/8 seats, disconnect, invalid JSON and oversized reply')

import {viewV1,checkBot} from './contract.mjs'
import sample from './entry.mjs'
checkBot(sample)
assert.throws(()=>checkBot({...sample,planRound:null}),/planRound/)
assert.throws(()=>checkBot({...sample,chooseAuctionBid:async()=>null}),/chooseAuctionBid/)
const common={board:[{championId:'x',items:[],internalOnly:'SECRET'}],augments:[],activeTraits:{},constructChoice:{}}
const obs={
  seed:'SECRET',truePool:'SECRET',currentBids:'SECRET',
  self:{...common,bench:[],itemsInventory:[],shop:[{championId:'x',nextShop:'SECRET'}]},
  opponents:[{...common,shop:'SECRET',xp:'SECRET',itemsInventory:'SECRET',bench:'SECRET',
    recentResults:[],benchPreview:[{championId:'x',star:2,items:'SECRET'}]}],
  auctionLots:[{lotIndex:0,bids:'SECRET'}],visiblePoolCounts:{x:2}
}
const v=viewV1(obs)
assert.ok(!JSON.stringify(v).includes('SECRET'))
assert.deepEqual(v.opponents[0].benchPreview,[{championId:'x',star:2}])
assert.equal(v.self.shop[0].championId,'x')
assert.equal(v.visiblePoolCounts.x,2)
console.log('PASS: entry validation and observation field boundaries')
