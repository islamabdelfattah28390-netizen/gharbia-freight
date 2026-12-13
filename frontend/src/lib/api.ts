export async function createShipment(body: CreateShipmentBody): Promise<ShipmentCreated> {
  const quote = await fetchQuote(body)
  const { data: sessionData } = await supabase.auth.getSession()
  const userId = sessionData.session?.user?.id

  if (!userId) {
    throw new ApiError('من فضلك سجّل دخول بحسابك الأول أو أنشئ حساب جديد لإرسال الطلب')
  }

  const normalizedWeight =
    body.cargo_weight_kg === undefined ||
    body.cargo_weight_kg === null ||
    Number(body.cargo_weight_kg) <= 0
      ? null
      : Number(body.cargo_weight_kg)

  const { data, error } = await supabase
    .from('shipments')
    .insert({
      merchant_id: userId,
      vehicle_type: body.vehicle_type,
      pickup_address: body.pickup_address,
      dropoff_address: body.dropoff_address,
      pickup_location: `SRID=4326;POINT(${body.pickup.lon} ${body.pickup.lat})`,
      dropoff_location: `SRID=4326;POINT(${body.dropoff.lon} ${body.dropoff.lat})`,
      distance_km: quote.distance_km,
      cargo_weight_kg: normalizedWeight,
      needs_loaders: body.needs_loaders ?? false,
      suggested_price: quote.breakdown.total,
      status: 'pending',
    })
    .select('id, status, distance_km, suggested_price')
    .single()

  if (error || !data) {
    console.error('Supabase insert shipment error:', error)
    throw new ApiError('مش قادر أبعت الطلب، جرب تاني')
  }

  return data as ShipmentCreated
}
