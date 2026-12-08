import type { NewProspect, NewRestaurant } from './store'

// Fictional sample data for the preview. Not real businesses.
export const SAMPLE_RESTAURANT: NewRestaurant = {
  google_place_id: 'SAMPLE_millbrook_juniper', name: 'Juniper Kitchen (sample)', address: '120 Market St, Millbrook',
  phone: '(555) 010-0120', website: null, google_maps_uri: null, google_price_level: 'PRICE_LEVEL_MODERATE',
  latitude: 36.1, longitude: -86.8, location_fetched_at: new Date().toISOString(),
}
const rows: [string, NewProspect['segment'], number, string, string][] = [
  ['Millbrook Family Dental', 'medical', 0.8, 'dentist', 'dental_office'], ['Harbor Logistics', 'office', 1.4, 'corporate_office', 'corporate_office'],
  ['Northgate Pediatrics', 'medical', 2.1, 'doctor', 'medical_practice'], ['Riverside Insurance Group', 'office', 3.0, 'insurance_agency', 'insurance_agency'],
  ['Millbrook High School', 'school', 3.6, 'secondary_school', 'school'], ['Elm Street Law', 'office', 4.2, 'lawyer', 'law_firm'],
  ['Millbrook Event Hall', 'partner', 6.5, 'event_venue', 'event_venue'], ['Lakeview Physical Therapy', 'medical', 8.9, 'physiotherapist', 'physical_therapy'],
  ['Millbrook State University', 'school', 12.4, 'university', 'university'], ['Crescent Tech Park', 'office', 14.8, 'corporate_office', 'corporate_office'],
  ['Valley Regional Hospital', 'medical', 18.3, 'hospital', 'hospital'], ['Summit Conference Center', 'partner', 24.0, 'convention_center', 'event_venue'],
]
export const sampleProspects = (restaurantId: string): NewProspect[] => rows.map(([name, segment, miles, type, buyer], i) => ({
  restaurant_id: restaurantId, google_place_id: `SAMPLE_p${i}`, name, address: 'Millbrook', google_maps_uri: null, primary_type: type,
  segment, buyer_type: buyer, fit_score: null, distance_miles: miles, radius_band: miles <= 10 ? 10 : miles <= 20 ? 20 : 30, latitude: null, longitude: null, location_fetched_at: null,
}))
