// Turns a folder of recordings into a pacenotes mod: one sound file and the list of where each call is in it.
import { CALLS, CORNERS, readWav, takesIn, wavOf } from './format.js';

// read(name): the bytes of a recording. Returns { voice, words, calls, missing }.
export async function packVoice(names, read) {
    const takes = takesIn(names, 'wav'), gone = CORNERS.filter(w => !takes.has(w)); if (gone.length) throw new Error(takes.size ? `These calls are missing, and every corner is needed: ${gone.join(', ')}.` : 'There are no recordings in that folder. Name them after the calls, such as hp_left1.wav. rally-mod pacenotes --words lists them.');
    let rate = 0, offset = 0, loudest = 0; const parts = [], words = {};
    for (const [call, files] of takes) for (const name of files.slice(0, 4)) {
        const w = readWav(await read(name)); if (!w || w.bits !== 16) throw new Error(`${name} is not a 16-bit WAV file. This makes one: ffmpeg -i in.mp3 -ar 24000 -ac 1 -c:a pcm_s16le out.wav`); if (rate && w.rate !== rate) throw new Error(`${name} has ${w.rate} samples a second and the others ${rate}. Give all of them the same.`); rate = w.rate;
        const n = Math.floor(w.pcm.length / w.channels), mono = Float32Array.from({ length: n }, (_, i) => { let s = 0; for (let c = 0; c < w.channels; c++) s += w.pcm[i * w.channels + c]; return s / w.channels; });
        // Silence off both ends, 10 ms kept.
        let from = 0, to = n - 1; while (from < to && Math.abs(mono[from]) < 330) from++; while (to > from && Math.abs(mono[to]) < 330) to--; if (to - from < rate / 50) throw new Error(`${name} is silent.`);
        const cut = mono.subarray(Math.max(0, from - rate / 100 | 0), Math.min(n, to + rate / 100 | 0)); for (const v of cut) loudest = Math.max(loudest, Math.abs(v)); parts.push(cut); (words[call] ??= []).push([offset, cut.length]); offset += cut.length;
    }
    const pcm = new Int16Array(offset), gain = 29000 / loudest; let at = 0; for (const p of parts) for (const v of p) pcm[at++] = Math.round(v * gain);
    return { voice: wavOf(pcm, rate), words, calls: Object.keys(words).length, missing: Object.keys(CALLS).filter(w => !words[w]) };
}
