import test from "node:test";
import assert from "node:assert/strict";
import { productionArtifactMode } from "../lib/production-artifacts/config.ts";

test("artifact mode defaults disabled and accepts explicit rollout modes",()=>{assert.equal(productionArtifactMode({}),"disabled");assert.equal(productionArtifactMode({PRODUCTION_ARTIFACTS:"shadow"}),"shadow");assert.equal(productionArtifactMode({PRODUCTION_ARTIFACTS:"required"}),"required");});
test("invalid artifact mode fails closed",()=>{assert.throws(()=>productionArtifactMode({PRODUCTION_ARTIFACTS:"on"}));});
