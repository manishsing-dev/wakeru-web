import test from 'node:test';
import assert from 'node:assert/strict';
import type {ITravelPlan} from '../../src/types/travelPlan.types.ts';
import {buildAtomicBookingLink,verifyAtomicBookingAck,verifyAtomicBookingReadback} from '../../src/lib/atomicPlannerBookingLink.ts';
const date='2027-01-10';
const ordinary={_id:'act0',time:'10:00',activity:'Walk',category:'activity' as const};
function plan():ITravelPlan{return {_id:'p',tripId:'t',version:5,updatedAt:'',packingList:[],
 itinerary:[{_id:'day',date,activities:[ordinary]}],
 accommodationDetails:[{_id:'s',hotelName:'Hotel',address:'Address',checkIn:date,checkOut:'2027-01-11',confirmationNo:'fictional',contact:'',notes:''}],
 flightDetails:[{_id:'f',type:'departure',airline:'Fixture',flightNo:'1',from:'A',to:'B',date,time:'09:15',status:'confirmed'}]} as ITravelPlan;}
test('atomic planner link does not resubmit activities or invent check-in time',()=>{
 const rendered=plan(),fresh=plan();const review=buildAtomicBookingLink(rendered,fresh,'stay','s',date);
 assert.equal(review.kind,'append');if(review.kind!=='append')return;
 assert.deepEqual(review.body,{bookingType:'stay',bookingId:'s',expectedVersion:5,expectedDate:date,targetDayId:'day',reviewedStatus:null,reviewedTime:null});
 assert.deepEqual(fresh.itinerary[0].activities,[ordinary]);
 const ackRaw={status:'success',data:{tripId:'t',bookingType:'stay',bookingId:'s',dayId:'day',activityId:'new',date,version:6,created:true,planningTime:null,planningTimeSource:'unknown',linkedBookingStatus:null}};
 const ack=verifyAtomicBookingAck(ackRaw,'t',review);assert.ok(ack);
 assert.equal(verifyAtomicBookingAck({...ackRaw,data:{...ackRaw.data,planningTime:'15:00'}},'t',review),null);
 assert.equal(verifyAtomicBookingAck({status:'success',data:{}},'t',review),null);
 const saved=plan();saved.version=6;saved.itinerary[0].activities?.push({_id:'new',time:'',activity:'Hotel check-in · Hotel',category:'stay',location:'Address',linkedBookingType:'stay',linkedBookingId:'s'});
 assert.equal(verifyAtomicBookingReadback(saved,review,ack),true);
 assert.equal(verifyAtomicBookingReadback(fresh,review,ack),false);
 assert.equal(buildAtomicBookingLink(rendered,saved,'stay','s',date).kind,'existing');
 saved.itinerary[0].activities?.push({...saved.itinerary[0].activities![1],_id:'dup'});
 assert.equal(verifyAtomicBookingReadback(saved,review,ack),false);
});
test('reviewed flight time, absent version, changed target, private and cancelled bookings are checked',()=>{
 const rendered=plan(),fresh=plan();
 const valid=buildAtomicBookingLink(rendered,fresh,'flight','f',date);assert.equal(valid.kind,'append');
 if(valid.kind==='append')assert.equal(valid.body.reviewedTime,'09:15');
 fresh.version=undefined;assert.equal(buildAtomicBookingLink(rendered,fresh,'flight','f',date).kind,'unavailable');
 const changed=plan();changed.itinerary[0]._id='other';assert.equal(buildAtomicBookingLink(rendered,changed,'flight','f',date).kind,'unavailable');
 const privatePlan=plan();Object.assign(privatePlan.flightDetails![0],{ownerUserId:'owner'});assert.equal(buildAtomicBookingLink(privatePlan,privatePlan,'flight','f',date).kind,'unavailable');
 const canceled=plan();canceled.flightDetails![0].status='cancelled';assert.equal(buildAtomicBookingLink(canceled,canceled,'flight','f',date).kind,'unavailable');
});
