import type { Business } from '../types/local.types';

const normal = (value: unknown) => typeof value === 'string' ? value.trim().toLowerCase() : '';
const slug = (value: unknown) => normal(value).replace(/[\s-]+/g, '_');
const categories: Record<string, string[]> = {
  stay: ['stay','hotel','resort','homestay','hostel','villa','lodge','guest_house','bnb'],
  dining: ['dining','restaurant','cafe','bakery','bar','food','bistro'],
  activity: ['activity','attraction','tour_guide','tour_operator','activity_provider','tour','experience'],
  rental: ['rental','bike_rental','car_rental','scooter','bike','car'],
  transport: ['transport','cab','taxi','rental','bike_rental','car_rental'],
  shop: ['shop','shopping','store','retail'],
};
export function matchesDiscoveryCategory(business: Business, selected: string): boolean {
  const target=slug(selected), actual=slug(business.category);
  if (!target || target==='all') return true;
  return actual===target || Boolean(categories[target]?.includes(actual));
}
export function matchesDiscoveryCity(business: Business, selected: string): boolean {
  return normal(selected)==='all' || Boolean(normal(selected) && normal(business.city)===normal(selected));
}
export function matchesDiscoveryText(business: Business, input: string): boolean {
  const query=normal(input);
  return !query || [
    business.businessName,business.city,business.address,business.description,business.category,
    ...(business.services??[]).flatMap(service=>[service.serviceName,service.serviceType,service.description]),
  ].some(value=>normal(value).includes(query));
}
export const verifiedDiscoveryListing=(business:Business)=>normal(business.verificationStatus)==='verified';
export function discoveryRating(business:Business):number|null {
  return typeof business.rating==='number'&&Number.isFinite(business.rating)&&business.rating>0&&business.rating<=5?business.rating:null;
}
const coordinate=(value:unknown,max:number):value is number=>typeof value==='number'&&Number.isFinite(value)&&Math.abs(value)<=max;
export function discoveryDistance(business:Business,coords:{lat:number;lng:number}):number|null {
  if(typeof business.distanceKm==='number'&&Number.isFinite(business.distanceKm)&&business.distanceKm>=0)return business.distanceKm;
  const {latitude,longitude}=business;
  if(!coordinate(coords.lat,90)||!coordinate(coords.lng,180)||!coordinate(latitude,90)||!coordinate(longitude,180))return null;
  const radians=(n:number)=>n*Math.PI/180;
  const a=Math.sin(radians(latitude-coords.lat)/2)**2+Math.cos(radians(coords.lat))*Math.cos(radians(latitude))*Math.sin(radians(longitude-coords.lng)/2)**2;
  return 6371*2*Math.asin(Math.sqrt(Math.min(1,Math.max(0,a))));
}
