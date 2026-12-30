import test from 'node:test';
import assert from 'node:assert/strict';
import { validatePlannerBooking, validPlannerCurrency, plannerCurrencyDecimals, validPlannerDuration, validPlannerFlightNumber, validPlannerDate, validPlannerTask } from '../../src/lib/plannerBookingValidation.ts';
import { bookingCostsByStatus } from '../../src/lib/bookingCostSummary.ts';
const flight = { type:'departure', status:'confirmed', from:'Mumbai (BOM)', to:'東京 (HND)', airline:'Air India', flightNo:'AI 203', currency:'JPY', cost:'15000', date:'2026-12-27', time:'17:22', duration:'8h 15m' };
test('planner validation rejects screenshot payload and cannot legitimize invalid currency',()=>{
 const {errors}=validatePlannerBooking('flight',{...flight,airline:'s',flightNo:'45435345',from:'345345345345',to:'534',duration:'232egtrhrt6yh',currency:'TYN',cost:'0e3'});
 for(const key of ['airline','flightNo','from','to','duration','currency','cost'])assert.ok(errors[key],key);
 assert.equal(validPlannerCurrency('TYN'),null);
 const totals=bookingCostsByStatus([{cost:12,currency:'TYN'},{cost:15000,currency:'JPY'}]);
 assert.deepEqual(totals.active,[{currency:'JPY',amount:15000}]);assert.equal(totals.activeUnknownCount,1);
});
test('international carrier route names and exact money precision',()=>{
 assert.deepEqual(validatePlannerBooking('flight',flight).errors,{});
 for(const code of ['SQ923','AI 203','U2 1234','B6 1','BAW123A'])assert.equal(validPlannerFlightNumber(code),true,code);
 for(const code of ['12345','ABC12345','AI 12&&','AA','1A55555'])assert.equal(validPlannerFlightNumber(code),false,code);
 for(const [currency,cost] of [['KWD','1.250'],['JPY','1'],['IDR','123.45'],['XOF','123'],['TND','1.001'],['UYW','1.0001']])assert.deepEqual(validatePlannerBooking('flight',{...flight,currency,cost}).errors,{},currency);
 assert.equal(plannerCurrencyDecimals('IDR'),2);assert.equal(plannerCurrencyDecimals('IQD'),3);
 for(const [currency,cost] of [['JPY','1.5'],['KWD','1.0001'],['INR','0e3'],['INR','0x12'],['INR','-1'],['INR','1.123'],['INR','1000000000001'],['UYW','999999999999.9999']])assert.ok(validatePlannerBooking('flight',{...flight,currency,cost}).errors.cost,cost);
});
test('stay and all transport kinds use manual validation, chronology remains explicit',()=>{
 const stay={hotelName:'ホテル',checkIn:'2026-12-27',checkOut:'2026-12-28',cost:'0',currency:'EUR'};
 assert.deepEqual(validatePlannerBooking('stay',stay).errors,{});
 assert.ok(validatePlannerBooking('stay',{...stay,hotelName:'123',checkOut:'2026-12-26'}).errors.checkOut);
 assert.ok(validatePlannerBooking('stay',{...stay,status:'invented'}).errors.status);
 for(const type of ['train','cab','taxi','ferry','car rental','bus','other'])assert.deepEqual(validatePlannerBooking('transport',{type,from:'Gare du Nord',to:'Gare de Lyon',currency:'EUR',cost:'25.50'}).errors,{});
 assert.ok(validatePlannerBooking('transport',{type:'train',from:'123',to:'Gare de Lyon',duration:'3h 99m'}).errors.from);
 assert.equal(validPlannerDate('2026-02-29'),false);assert.equal(validPlannerDate('2028-02-29'),true);
 for(const d of ['3h 25m','45m','2d 3h','03:25','1 hour 2 minutes'])assert.equal(validPlannerDuration(d),true,d);
 for(const d of ['0m','3h 99m','4:87','232egtrhrt6yh','2d 32h'])assert.equal(validPlannerDuration(d),false,d);
 assert.equal(validPlannerTask('12345'),false);assert.equal(validPlannerTask('確認予約'),true);
});

test('duration hours and minutes follow the same 30-day maximum as labelled durations',()=>{
 assert.ok(validatePlannerBooking('flight',{...flight,duration:'999:59'}).errors.duration);
 assert.equal(validatePlannerBooking('flight',{...flight,duration:'720:00'}).errors.duration,undefined);
});
