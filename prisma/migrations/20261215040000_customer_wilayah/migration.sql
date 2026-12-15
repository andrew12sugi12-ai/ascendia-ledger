-- Customer region: provinsi (province) + kota/kabupaten (city).
ALTER TABLE "Customer" ADD COLUMN "province" TEXT;
ALTER TABLE "Customer" ADD COLUMN "city" TEXT;
