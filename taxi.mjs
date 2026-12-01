// AST-Logs logo is integrated here: taxi figures stay in the ledger; the logo is placed on statement and receipt files.
// Money is always integer minor units.
export function taxiCommissionMinor(grossMinor, sharePercent) {
  if (!Number.isSafeInteger(grossMinor) || grossMinor < 0) throw new RangeError('Gross fare must be a non-negative integer in minor units.');
  if (!Number.isFinite(sharePercent) || sharePercent < 0 || sharePercent > 100) throw new RangeError('Driver share must be between 0 and 100%.');
  return Math.round(grossMinor * Math.round(sharePercent * 100) / 10000);
}
export function fleetNetMinor(grossMinor, driverShareMinor) {
  if (!Number.isSafeInteger(grossMinor) || !Number.isSafeInteger(driverShareMinor) || grossMinor < 0 || driverShareMinor < 0 || driverShareMinor > grossMinor) throw new RangeError('Invalid fleet revenue/share amounts.');
  return grossMinor - driverShareMinor;
}
export function validateTaxiAssignment(vehicles, vehicleId, driverId) {
  const vehicle = vehicles.find(v => v.id === vehicleId && v.active);
  if (!vehicle) throw new Error('Choose an active vehicle.');
  if (driverId && vehicles.some(v => v.active && v.id !== vehicleId && v.driver_id === driverId)) throw new Error('Driver is already assigned to another active vehicle.');
  return vehicle;
}
export function createTaxiRevenueEntry({ id, vehicleId, driverId, date, grossMinor, sharePercent, tripCount = 1, distanceKm = 0, description = '', createdAt = new Date().toISOString() }) {
  const driverShareMinor = taxiCommissionMinor(grossMinor, sharePercent);
  if (!vehicleId || !driverId || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Vehicle, driver and valid business date are required.');
  if (!Number.isInteger(tripCount) || tripCount < 1) throw new RangeError('Trip count must be at least one.');
  if (!Number.isFinite(distanceKm) || distanceKm < 0) throw new RangeError('Distance cannot be negative.');
  return { id, type: 'fare', taxi_trip: true, vehicle_id: vehicleId, driver_id: driverId, business_date: date, amount_minor: grossMinor, driver_share_minor: driverShareMinor, trip_count: tripCount, distance_km: distanceKm, description: String(description).trim(), created_at: createdAt, voided_at: null };
}
