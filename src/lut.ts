import * as web3 from "@solana/web3.js";
import { loadKeypair } from "./load-keypair";

async function createlookUpTables(
    payer: web3.Keypair,
    connection: web3.Connection,
    addressesToStore: web3.PublicKey[]
) {

    // Must be a slot already in every validator's SlotHashes sysvar.
    // "confirmed" can be ahead of the leader processing our tx (devnet desync)
    // and we'd get "<slot> is not a recent slot". "finalized" is always safe.
    const slot = await connection.getSlot("finalized");


    const [lookupTableInst, lookupTableAddress] = web3.AddressLookupTableProgram.createLookupTable({
        authority: payer.publicKey,
        payer: payer.publicKey,
        recentSlot: slot
    });

    console.log(`Lookup table address: ${lookupTableAddress.toBase58()}`);


    // Store the addresses the consuming tx will reference, so the message can
    // refer to them by 1-byte index instead of 32-byte literal addresses.
    const extendInstruction = web3.AddressLookupTableProgram.extendLookupTable({
        payer: payer.publicKey,
        authority: payer.publicKey,
        lookupTable: lookupTableAddress,
        addresses: addressesToStore
    });

    // Send create + extend in ONE v0 transaction.
    // They have to land together; otherwise fetchLookUpTable returns null.
    const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash();
    const messageV0 = new web3.TransactionMessage({
        payerKey: payer.publicKey,
        recentBlockhash: blockhash,
        instructions: [lookupTableInst, extendInstruction]
    }).compileToV0Message();

    const tx = new web3.VersionedTransaction(messageV0);
    tx.sign([payer]);

    const sig = await connection.sendTransaction(tx);
    const conf = await connection.confirmTransaction(
        { signature: sig, blockhash, lastValidBlockHeight },
        "confirmed"
    );
    if (conf.value.err) {
        throw new Error(`create+extend tx failed: ${JSON.stringify(conf.value.err)}`);
    }
    console.log(
        `Created LUT: https://explorer.solana.com/tx/${sig}?cluster=devnet`
    );

    return lookupTableAddress;
}

async function fetchLookUpTable(lookupTableAddress: web3.PublicKey, connection: web3.Connection) {
    const lookUpTableAccount = (await connection.getAddressLookupTable(lookupTableAddress)).value;

    console.log(`Table address fetched from cluster: ${lookUpTableAccount?.key.toBase58()}`)

    for (let i = 0; i < lookUpTableAccount!?.state.addresses.length; i++) {
        const address = lookUpTableAccount?.state.addresses[i];
        console.log(i, address);
    }

    return lookUpTableAccount
}

async function useLookUpTable(
    payer: web3.Keypair,
    connection: web3.Connection,
    lookupTableAccount: web3.AddressLookupTableAccount | null,
    recipients: web3.PublicKey[]
) {
    const rentExempt = await connection.getMinimumBalanceForRentExemption(0);

    const arrayOfInstructions = recipients.map((recipient) => web3.SystemProgram.transfer({
        fromPubkey: payer.publicKey,
        toPubkey: recipient,
        lamports: rentExempt
    }))
    const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash();

    if (!lookupTableAccount) {
        throw new Error("lookupTableAccount can not be null")
    }
    const messageV0 = new web3.TransactionMessage({
        payerKey: payer.publicKey,
        recentBlockhash: blockhash,
        instructions: arrayOfInstructions
    }).compileToV0Message([lookupTableAccount]);


    console.log(`Static account keys:    ${messageV0.staticAccountKeys.length}`);
    console.log(`Address table lookups:  ${messageV0.addressTableLookups.length}`);
    for (const l of messageV0.addressTableLookups) {
        console.log(
            `  ${l.accountKey.toBase58()}  ` +
            `writable=[${l.writableIndexes.join(",")}]  ` +
            `readonly=[${l.readonlyIndexes.join(",")}]`
        );
    }

    const transactionV0 = new web3.VersionedTransaction(messageV0);

    transactionV0.sign([payer]);

    const txId = await connection.sendTransaction(transactionV0);
    const conf = await connection.confirmTransaction(
        { signature: txId, blockhash, lastValidBlockHeight },
        "confirmed"
    );
    if (conf.value.err) {
        throw new Error(`tx failed: ${JSON.stringify(conf.value.err)}`);
    }
    console.log(
        `Transaction with LUT Lookup: https://explorer.solana.com/tx/${txId}?cluster=devnet`
    );
}

async function main() {
    const payer = loadKeypair("vergEZGyWvyRz7mm9zxBc1UNF18ZsvMSEwnjsuSNY9C.json")

    const connection = new web3.Connection(web3.clusterApiUrl("devnet"), "confirmed")


    const recipients = Array.from({ length: 20 }, () => web3.Keypair.generate().publicKey);

    const lookupTableAddress = await createlookUpTables(payer, connection, recipients);

    // A LUT cannot be referenced in the SAME slot it was created in. Wait one
    // confirmed slot so the consuming tx in useLookUpTable doesn't get rejected
    const createSlot = await connection.getSlot("confirmed");
    while ((await connection.getSlot("confirmed")) <= createSlot) {
        await new Promise(r => setTimeout(r, 400));
    }

    const lookUpTableAccount = await fetchLookUpTable(lookupTableAddress, connection);
    await useLookUpTable(payer, connection, lookUpTableAccount, recipients)
}

main()