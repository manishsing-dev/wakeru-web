/** Legacy booking-ID completion is deliberately unavailable. A host must
 * review the actual reservation in its current business scope. No upstream
 * mutation is attempted from this alias. */
export async function POST() {
  return Response.json({success:false,error:{code:'RESERVATION_COMPLETION_REQUIRES_RESERVATION',
    message:'Review the exact current reservation before completing it.'}},
  {status:409,headers:{'Cache-Control':'no-store'}});
}
