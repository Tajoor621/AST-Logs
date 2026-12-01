// AST-Logs logo is integrated here: these checks cover taxi math used beside the branded exports.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { taxiCommissionMinor, fleetNetMinor, validateTaxiAssignment, createTaxiRevenueEntry } from '../taxi.mjs';

test('commission uses integer minor units and percent rounding', () => {
  assert.equal(taxiCommissionMinor(36000, 60), 21600);
  assert.equal(taxiCommissionMinor(333, 50), 167);
  assert.throws(() => taxiCommissionMinor(100, 101), /between 0 and 100/);
  assert.throws(() => taxiCommissionMinor(-1, 20), RangeError);
});
test('fleet net correctly subtracts driver commission', () => {
  assert.equal(fleetNetMinor(36000, 21600), 14400);
  assert.throws(() => fleetNetMinor(100, 101), /Invalid/);
});
test('vehicle assignment blocks driver assigned elsewhere', () => {
  const fleet = [{ id:'v1',active:true,driver_id:'d1' },{ id:'v2',active:true,driver_id:'' }];
  assert.equal(validateTaxiAssignment(fleet,'v2','d2').id,'v2');
  assert.throws(() => validateTaxiAssignment(fleet,'v2','d1'), /already assigned/);
  assert.throws(() => validateTaxiAssignment(fleet,'missing','d2'), /active vehicle/);
});
test('taxi revenue entry contains normalized values and commission', () => {
  const entry = createTaxiRevenueEntry({ id:'t1',vehicleId:'v1',driverId:'d1',date:'2026-01-10',grossMinor:36000,sharePercent:60,tripCount:12,distanceKm:80,description:'Airport shifts',createdAt:'2026-01-10T00:00:00Z' });
  assert.equal(entry.amount_minor,36000);
  assert.equal(entry.driver_share_minor,21600);
  assert.equal(entry.trip_count,12);
  assert.equal(entry.distance_km,80);
  assert.throws(() => createTaxiRevenueEntry({id:'t2',vehicleId:'v1',driverId:'d1',date:'bad',grossMinor:10,sharePercent:0}),/valid business date/);
});
