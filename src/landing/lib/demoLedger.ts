export const demoTravelers = ['Asha', 'Riya', 'Dev', 'Kabir'] as const;
export type DemoExpense = { title:string; payer:typeof demoTravelers[number]; amount:number };

export const demoTrips = [
  { id:'goa', title:'Goa Weekend', location:'Goa, India', currency:'INR', days:3, stops:['Arrive in Panaji','Old Goa & cafés','Beach day and return'], expenses:[
    {title:'Accommodation',payer:'Asha',amount:8000},
    {title:'Shared transport',payer:'Riya',amount:2400},
    {title:'Meals',payer:'Dev',amount:1600},
    {title:'Activities',payer:'Kabir',amount:4000},
  ] },
  { id:'highlands', title:'Highlands Escape', location:'Scotland, UK', currency:'GBP', days:3, stops:['Arrive in Edinburgh','Highland day trip','Return to Edinburgh'], expenses:[
    {title:'Hostel',payer:'Asha',amount:240},
    {title:'Shared transport',payer:'Riya',amount:80},
  ] },
  { id:'lisbon', title:'Lisbon Days', location:'Lisbon, Portugal', currency:'EUR', days:3, stops:['Arrive in Lisbon','Alfama & viewpoints','Belém and return'], expenses:[
    {title:'Accommodation',payer:'Asha',amount:360},
    {title:'Shared transport',payer:'Riya',amount:80},
    {title:'Meals',payer:'Dev',amount:120},
    {title:'Activities',payer:'Kabir',amount:40},
  ] },
] as const;

export function buildDemoLedger(expenses: readonly DemoExpense[]) {
  const total = expenses.reduce((sum,row) => sum + row.amount,0);
  const share = total / demoTravelers.length;
  const balances = demoTravelers.map(name => ({
    name,
    net: expenses.filter(row=>row.payer===name).reduce((sum,row)=>sum+row.amount,0)-share,
  }));
  return {total,share,balances};
}

export function demoMoney(amount:number,currency:string) {
  return new Intl.NumberFormat(currency==='INR'?'en-IN':currency==='GBP'?'en-GB':'en-IE',{
    style:'currency',currency,minimumFractionDigits:0,maximumFractionDigits:2
  }).format(amount);
}
