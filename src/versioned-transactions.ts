import web3, { LAMPORTS_PER_SOL } from "@solana/web3.js";
import { loadKeypair } from "./load-keypair";

async function versionedTransaction() {

    const payer = loadKeypair("vergEZGyWvyRz7mm9zxBc1UNF18ZsvMSEwnjsuSNY9C.json")
    const receiver = new web3.Keypair()


    const connection = new web3.Connection(web3.clusterApiUrl("devnet"))


    let minRent = await connection.getMinimumBalanceForRentExemption(0);
    let blockhash = await connection.getLatestBlockhash().then((res) => res.blockhash);;
    console.log(blockhash)

    const instructions = [
        web3.SystemProgram.transfer({
            fromPubkey: payer.publicKey,
            toPubkey: receiver.publicKey,
            lamports: minRent
        })
    ];

    // Create v0 compatible message

    const messageV0 = new web3.TransactionMessage({
        payerKey: payer.publicKey,
        recentBlockhash: blockhash,
        instructions
    }).compileToV0Message()

    const txn = new web3.VersionedTransaction(messageV0);

    txn.sign([payer]);

    const txId = await connection.sendTransaction(txn);
    console.log(`https://explorer.solana.com/tx/${txId}?cluster=devnet`)

}


versionedTransaction()
