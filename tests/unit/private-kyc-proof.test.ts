import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { exactKycAuditReview, exactKycDocumentReview, exactKycSubmission, privateKycReviewIdentity, validPrivateKycUpload, verifiedAdminKycRows, verifiedPrivateKycUrl, verifiedVendorKycRead } from '../../src/lib/privateKycProof.ts';
const now = Date.parse('2026-12-27T09:00:00Z');
const exp = Math.floor(now/1000)+600;
const document = {id:'doc-1',verificationId:'ver-1',documentType:'id_proof',status:'pending',privateUploadProvenance:'verified_private_receipt',documentUrl:'private-kyc://biz-1/id.pdf',metadataJson:{provider:'local_private',publicId:'biz-1/id.pdf',isPrivate:true}};
const url = `/api/v1/vendor/assets/kyc/download?key=${encodeURIComponent('biz-1/id.pdf')}&expires=${exp}&sig=${'a'.repeat(64)}`;
const signed = (signedUrl: string, extra: Record<string,unknown> = {}) => ({success:true,data:{signedUrl,expiresAt:new Date(exp*1000).toISOString(),isPrivate:true,...extra}});
const origin='https://www.wakeru.net';
describe('KYC private document proof',()=>{
  it('opens only the exact fresh private HMAC key and refuses raw, public, cross-document or expired URLs',()=>{
    assert.equal(verifiedPrivateKycUrl(signed(url),document,'biz-1',origin,now),origin+url);
    assert.throws(()=>verifiedPrivateKycUrl(signed(url),{...document,privateUploadProvenance:'review_required'},'biz-1',origin,now));
    for(const response of [
      signed(url,{isPrivate:false}),
      signed('https://evil.example.test/id.pdf'),
      signed('javascript:alert(1)'),
      signed(url.replace('biz-1%2Fid.pdf','biz-2%2Fid.pdf')),
      signed(url.replace('biz-1%2Fid.pdf','biz-1%2Fother.pdf')),
      signed(url+'&sig='+'b'.repeat(64)),
      signed(url,{documentId:'wrong'}),
      signed(url,{expiresAt:new Date(now-1000).toISOString()}),
      signed(url,{expiresAt:new Date(now+86400000).toISOString()}),
    ]) assert.throws(()=>verifiedPrivateKycUrl(response,document,'biz-1',origin,now));
  });
  it('accepts exact signed authenticated Cloudinary assets, never a public upload path or third-party domain',()=>{
    const cloudDoc={id:'doc-2',privateUploadProvenance:'verified_private_receipt',documentUrl:'https://res.cloudinary.com/example/raw/authenticated/v1/wakeru/kyc/biz-1/id.pdf',
      metadataJson:{provider:'cloudinary',publicId:'wakeru/kyc/biz-1/id.pdf',isPrivate:true}};
    const good='https://res.cloudinary.com/example/raw/authenticated/s--abc_def--/v1/wakeru/kyc/biz-1/id.pdf';
    assert.equal(verifiedPrivateKycUrl(signed(good),cloudDoc,'biz-1',origin,now),good);
    assert.throws(()=>verifiedPrivateKycUrl(signed(good.replace('/authenticated/','/upload/')),cloudDoc,'biz-1',origin,now));
    assert.throws(()=>verifiedPrivateKycUrl(signed(good.replace('/biz-1/id.pdf','/biz-1/other.pdf')),cloudDoc,'biz-1',origin,now));
    assert.throws(()=>verifiedPrivateKycUrl(signed(good.replace('res.cloudinary.com','evil.example.test')),cloudDoc,'biz-1',origin,now));
  });
  it('invalidates a previously reviewed identity when the same document row changes',()=>{
    const original = privateKycReviewIdentity(document,'biz-1');
    assert.ok(original);
    assert.equal(privateKycReviewIdentity({...document},'biz-1'),original);
    assert.notEqual(privateKycReviewIdentity({...document,expiresAt:'2027-01-01T00:00:00Z'},'biz-1'),original);
    assert.notEqual(privateKycReviewIdentity({...document,updatedAt:'2026-12-27T10:00:00Z'},'biz-1'),original);
    assert.notEqual(privateKycReviewIdentity({...document,documentUrl:'private-kyc://biz-1/new.pdf',metadataJson:{...document.metadataJson,publicId:'biz-1/new.pdf'}},'biz-1'),original);
    assert.equal(privateKycReviewIdentity({...document,verificationId:undefined},'biz-1'),null);
  });
  it('requires the exact private upload identity and matching opaque receipt in metadata',()=>{
    const payload={...document,uploadReceipt:'opaque-receipt.example',metadataJson:{...document.metadataJson,uploadReceipt:'opaque-receipt.example',mimeType:'application/pdf',fileSizeBytes:12,originalName:'id.pdf'}};
    assert.equal(validPrivateKycUpload({success:true,data:payload},'biz-1','id_proof'),true);
    assert.equal(validPrivateKycUpload({success:true,data:document},'biz-1','id_proof'),false);
    assert.equal(validPrivateKycUpload({success:true,data:{...payload,metadataJson:{...payload.metadataJson,uploadReceipt:'other'}}},'biz-1','id_proof'),false);
    assert.equal(validPrivateKycUpload({success:true,data:{...payload,documentUrl:'https://example.test/id.pdf'}},'biz-1','id_proof'),false);
    assert.equal(validPrivateKycUpload({success:true,data:payload},'biz-2','id_proof'),false);
  });
  it('rejects mismatched verification records and stale admin rows while preserving genuine empty proof',()=>{
    const verificationRecord={id:'ver-1',businessId:'biz-1',status:'pending',documents:[document]};
    const payload={businessId:'biz-1',status:'pending',requiredDocuments:[{key:'id_proof',label:'ID',isRequired:true}],verificationRecord};
    assert.equal(verifiedVendorKycRead({success:true,data:payload},'biz-1','IN'),true);
    assert.equal(verifiedVendorKycRead({success:true,data:payload},'biz-2','IN'),false);
    assert.equal(verifiedVendorKycRead({success:true,data:{...payload,verificationRecord:{...verificationRecord,documents:[{...document,metadataJson:{...document.metadataJson,uploadReceipt:'leak'}}]}}},'biz-1'),false);
    assert.equal(verifiedVendorKycRead({success:true,data:{...payload,verificationRecord:{...verificationRecord,documents:[{...document,verificationId:'other'}]}}},'biz-1'),false);
    const pagination={page:1,limit:20,total:1,totalPages:1};
    assert.equal(verifiedAdminKycRows({success:true,data:[verificationRecord],pagination},'biz-1',1,20),true);
    assert.equal(verifiedAdminKycRows({success:true,data:[verificationRecord],pagination},'biz-2',1,20),false);
    assert.equal(verifiedAdminKycRows({success:false,data:[],pagination:{...pagination,total:0,totalPages:0}},'biz-1',1,20),false);
    assert.equal(verifiedAdminKycRows({success:true,data:[],pagination:{...pagination,total:0,totalPages:0}},'biz-1',1,20),true);
  });
  it('acknowledges only the exact business, verification and document action receipts',()=>{
    assert.equal(exactKycSubmission({success:true,data:{businessId:'biz-1',verificationId:'ver-1',status:'under_review'}},'biz-1'),true);
    assert.equal(exactKycSubmission({success:true,data:{businessId:'biz-2',verificationId:'ver-1',status:'under_review'}},'biz-1'),false);
    assert.equal(exactKycDocumentReview({success:true,data:{id:'doc-1',verificationId:'ver-1',status:'verified'}},'doc-1','ver-1','verified'),true);
    assert.equal(exactKycDocumentReview({success:true,data:{id:'doc-1',verificationId:'wrong',status:'verified'}},'doc-1','ver-1','verified'),false);
    assert.equal(exactKycAuditReview({success:true,data:{id:'ver-1',businessId:'biz-1',status:'verified'}},'ver-1','biz-1','verified'),true);
    assert.equal(exactKycAuditReview({success:true,data:{id:'ver-1',businessId:'biz-2',status:'verified'}},'ver-1','biz-1','verified'),false);
  });
});
