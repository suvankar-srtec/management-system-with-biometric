export function releasedDevicePool(sql){
 return sql`SELECT DISTINCT ON(d.serial) d.serial,d.name,host(d.ip_address) AS address,d.released_at
  FROM biometric_devices d WHERE d.released_at IS NOT NULL
  AND NOT EXISTS(SELECT 1 FROM biometric_devices current WHERE current.serial=d.serial AND current.released_at IS NULL)
  ORDER BY d.serial,d.released_at DESC`;
}
