import { AuctionState } from "./types";

const state: AuctionState = {
  status: 'LOBBY',
  teams: {
    t1: { id: 't1', name: 'Mumbai Strikers', ownerId: 'u1', purse: 10000, squad: [] },
    // add a second team, t2
    t2: { id: 't2', name: 'Delhi Daredevils', ownerId: 'u2', purse: 10000, squad: [] }
  },
  lots: [
    // add one Player object. Check which fields the type forces you to write.
    {id:'1',name:'Mukesh Amit Jain',role:'BAT',batting:80,bowling:20,basePrice:1000,soldPrice:null}
  ],
  lotIndex: -1,
  current: null,
  version: 0,
  seq: 0,
};

console.log(state.status)