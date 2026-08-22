import test from "node:test";
import assert from "node:assert/strict";
import { validateInventoryTransactionDirection } from "../lib/inventory/ledger.ts";
test("ledger directions enforce controlled signs",()=>{validateInventoryTransactionDirection("INITIAL_BALANCE",12);validateInventoryTransactionDirection("SALE",-1);assert.throws(()=>validateInventoryTransactionDirection("SALE",1));assert.throws(()=>validateInventoryTransactionDirection("RECEIPT",0));assert.throws(()=>validateInventoryTransactionDirection("INITIAL_BALANCE",-1));});
