// All money is in integer lakhs (100 lakh = 1 Cr)
export const STARTING_PURSE = 10_000; // ₹100 Cr

// All time values are in milliseconds

export const LOT_DURATION_MS = 15_000;     // 15 seconds
export const BID_EXTENSION_MS = 10_000;    // 10 seconds

export function getIncrement(currentBid: number): number {
  // if currentBid is below ₹5 Cr (in lakhs: ____) return ____
  // otherwise return ____
  if(currentBid < 5000){
    return 20;
  }
  return 25;
}

console.log(getIncrement(0));
console.log(getIncrement(499));
console.log(getIncrement(500));
console.log(getIncrement(5000));
