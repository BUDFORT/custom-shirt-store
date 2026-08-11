import test from "node:test";
import assert from "node:assert/strict";
import { customDesignConfig } from "../lib/designs/config.ts";

const base={CUSTOM_DESIGNS:"enabled",DESIGN_SESSION_SECRET:"x".repeat(32),DESIGN_PENDING_ASSET_TTL_HOURS:"24"};
test("local design storage continues to fail closed in production",()=>{assert.throws(()=>customDesignConfig({...base,DESIGN_STORAGE_DRIVER:"local",NODE_ENV:"production"}),/unavailable/);});
test("S3-compatible private storage requires complete HTTPS configuration",()=>{const config=customDesignConfig({...base,NODE_ENV:"production",DESIGN_STORAGE_DRIVER:"s3",DESIGN_S3_ENDPOINT:"https://account.r2.cloudflarestorage.com",DESIGN_S3_BUCKET:"threadform-private",DESIGN_S3_ACCESS_KEY_ID:"access",DESIGN_S3_SECRET_ACCESS_KEY:"secret",DESIGN_S3_PREFIX:"threadform"});assert.equal(config.enabled,true);if(config.enabled)assert.equal(config.driver,"s3");assert.throws(()=>customDesignConfig({...base,DESIGN_STORAGE_DRIVER:"s3",DESIGN_S3_ENDPOINT:"http://insecure.example",DESIGN_S3_BUCKET:"bucket",DESIGN_S3_ACCESS_KEY_ID:"access",DESIGN_S3_SECRET_ACCESS_KEY:"secret"}),/unavailable/);});
