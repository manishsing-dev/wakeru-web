import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { verifiedListingPage, verifiedListingDetail, verifiedCreatedDraft, draftResultUncertain, servicePreviewBookingMode, servicePreviewPriceMinor } from '../../src/lib/vendorDraftFlow.ts';
const listing={id:'qa1', businessName:'Synthetic hotel', category:'hotel',regionCode:'IN',status:'draft',verificationStatus:'pending'};
const page=(data:unknown[],total=data.length)=>({success:true,data,pagination:{page:1,limit:20,total,totalPages:total?1:0}});
describe('Vendor listing evidence',()=>{
  it('distinguishes a verified empty result, a draft and an unavailable directory',()=>{
    assert.equal(verifiedListingPage(page([]),1,20,'IN'),true);
    assert.equal(verifiedListingPage(page([listing]),1,20,'IN'),true);
    assert.equal(verifiedListingPage({success:false,data:[],pagination:{page:1,limit:20,total:0}},1,20,'IN'),false);
    assert.equal(verifiedListingPage({success:true,data:[]},1,20,'IN'),false);
    assert.equal(verifiedListingPage(page([],2),1,20,'IN'),false);
    assert.equal(verifiedListingPage(page([listing,listing]),1,20,'IN'),false);
    assert.equal(verifiedListingPage(page([{...listing,regionCode:'US'}]),1,20,'IN'),false);
  });
  it('rejects missing, mismatched or cross-region details',()=>{
    assert.equal(verifiedListingDetail({success:true,data:listing},'qa1','IN'),true);
    assert.equal(verifiedListingDetail({success:true,data:listing},'qa2','IN'),false);
    assert.equal(verifiedListingDetail({success:true,data:null},'qa1','IN'),false);
    assert.equal(verifiedListingDetail({success:true,data:listing},'qa1','EU'),false);
  });
  it('acknowledges only the exact current private draft; blocks ambiguous retries',()=>{
    const scope={vendorId:'v1',region:'IN'}, request={businessName:listing.businessName,category:listing.category};
    assert.equal(verifiedCreatedDraft({success:true,data:{...listing,vendorId:'v1'}},scope,request),'qa1');
    assert.equal(verifiedCreatedDraft({success:true,data:{...listing,vendorId:'v2'}},scope,request),null);
    assert.equal(verifiedCreatedDraft({success:true,data:{id:'qa1'}},scope,request),null);
    assert.equal(draftResultUncertain({status:503}),true);
    assert.equal(draftResultUncertain({status:400}),false);
  });
  it('does not promise a request or invented price for unapproved listings and unknown catalog',()=>{
    const active={status:'active',verificationStatus:'verified',isOpen:true};
    const service={status:'published',isAvailable:true,instantBook:true};
    assert.equal(servicePreviewBookingMode(listing,service,{isQuoteOnly:true}),'unavailable');
    assert.equal(servicePreviewBookingMode(active,service,null),'unverified');
    assert.equal(servicePreviewBookingMode(active,service,{isQuoteOnly:true}),'quote');
    assert.equal(servicePreviewBookingMode(active,service,{supportsTimeSlots:true}),'slot');
    assert.equal(servicePreviewBookingMode(active,service,{}),'request');
    assert.equal(servicePreviewPriceMinor(undefined),null);
    assert.equal(servicePreviewPriceMinor(137550),137550);
  });
});
