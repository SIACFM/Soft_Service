const { z } = require("zod");
const { id } = require("./commonValidator");

const siteName = z.string().trim().min(1).max(150);
const address = z.string().trim().min(1).max(500);
const locationIds = { governmentId: id, districtId: id };
const serviceIds = z.array(id).max(100).default([]);

const createBranchSchema = z.object({ siteName, address, ...locationIds, serviceIds });
const updateBranchSchema = z.object({
  siteName: siteName.optional(), address: address.optional(),
  ...Object.fromEntries(Object.entries(locationIds).map(([key, value]) => [key, value.optional()])),
  serviceIds: serviceIds.optional(),
}).refine((value) => Object.keys(value).length > 0, "Nothing to update");

module.exports = { createBranchSchema, updateBranchSchema };
