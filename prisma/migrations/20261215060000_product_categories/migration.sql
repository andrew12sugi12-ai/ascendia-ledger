-- Richer product taxonomy: split Components (frames/parts from Box A & B) out of
-- Spare Parts, and add a Packaging category for boxes and packing materials.
ALTER TYPE "ProductCategory" ADD VALUE IF NOT EXISTS 'COMPONENT' AFTER 'SPAREPART';
ALTER TYPE "ProductCategory" ADD VALUE IF NOT EXISTS 'PACKAGING' AFTER 'BICYCLE';
