/**
 * MusicSystem — looping background music plus intermittent ambient one-shots.
 *
 * Three independent layers:
 *  - Music: one looping track at a time, crossfaded on change. Each map declares its
 *    own track, and a higher-priority override (combat, boss) can take over
 *    temporarily and then hand back to the map's ambient track.
 *  - Bed: one quiet looping recording (rain, wind, room tone) under the music, crossfaded on
 *    change and mixed apart from it so the two balance independently.
 *  - Ambient sounds: a pool of one-shots played at random intervals to keep a map
 *    from feeling static (distant screams, creaking metal).
 *
 * Both are fed by `setAmbience` from the map's fields, filtered by the weather: while `weatherRuntime`
 * says rain, a global rain bed (outdoor or indoor, by the map's `indoor`) stands in where the map has no
 * `ambientBed`, rain one-shots join the pool, and a change re-applies them (`pickAmbience`).
 *
 * Playback is gated on the first user gesture, since browsers block audio before
 * then; requests made earlier are queued and flushed once unlocked.
 */
import { Howl } from 'howler';
import { debugRuntime, MUSIC_FADE_MS, MUSIC_VOLUME } from '../../constants';
import { Weather, weatherRuntime } from '../../entities/world/Weather';
import { gameStore } from '../../state/gameStore';
import { SoundDebugHUD } from '../../ui/debug/SoundDebugHUD';
import { resolveAssetPath } from '../../utils/assetPath';
import { cosmeticRandom } from '../../Rng';

export function getMusicPlaybackVolume(): number {
	return gameStore.getState().musicEnabled ? MUSIC_VOLUME : 0;
}

/** Higher priority wins the music layer; a track only plays if nothing above it is active. */
export enum MusicPriority {
	AMBIENT = 0,
	COMBAT = 1,
	BOSS = 2,
}

interface MusicTrack {
	path: string;
	howl: Howl;
	priority: MusicPriority;
}

/** A map's ambient audio — the `MapChunk` fields of the same names. */
export interface MapAmbience {
	ambientMusic?: string;
	ambientBed?: string;
	ambientSounds?: string[];
	indoor?: boolean;
}

/** Rain audio, global to every map: the bed by `indoor`, and the one-shots added to the pool. */
export const RAIN_AUDIO = {
	outdoorBed: '/audio/ambient/loops/forest.ogg',
	indoorBed: '/audio/ambient/loops/interior.ogg',
	sounds: ['/audio/ambient/oneshots/thunder-far.ogg'],
};

/** The bed and one-shot pool for a map in the given weather. */
export function pickAmbience(
	{ ambientBed, ambientSounds = [], indoor }: MapAmbience,
	raining: boolean,
): { bed: string | null; sounds: string[] } {
	if (!raining) return { bed: ambientBed ?? null, sounds: ambientSounds };
	const rainBed = indoor ? RAIN_AUDIO.indoorBed : RAIN_AUDIO.outdoorBed;
	return {
		bed: ambientBed ?? rainBed,
		sounds: [...ambientSounds, ...RAIN_AUDIO.sounds],
	};
}

/** Volume for the bed — it sits under the music, not on top of it. */
const BED_VOLUME = 0.3;

/** Volume for ambient one-shots — mixed below music so they sit in the background. */
const AMBIENT_VOLUME = 0.25;

/**
 * [min, max] milliseconds between ambient one-shots. Long on purpose: they are far-off events
 * (a groan, thunder, a crow) over a quiet bed, and the silence between them is the mood.
 */
const AMBIENT_INTERVAL_MIN = 10000;
const AMBIENT_INTERVAL_MAX = 28000;

/** Seconds of a track shown in the debug overlay, since loops have no natural end. */
const DEBUG_TRACK_DISPLAY_MS = 4000;

/** Fallback duration (s) for the debug overlay if a one-shot's length is unknown. */
const DEBUG_AMBIENT_FALLBACK_SECONDS = 3;

export class MusicSystem {
	private current: MusicTrack | null = null;
	private musicAmbient: MusicTrack | null = null;
	private cache = new Map<string, Howl>();
	private ambience: MapAmbience = {};

	private bed: { path: string; howl: Howl } | null = null;
	private pendingBed: string | null = null;

	private ambientSounds: string[] = [];
	private ambientTimer: ReturnType<typeof setTimeout> | null = null;

	private unlocked = false;
	private pendingMusic: string | null = null;
	private pendingAmbient: string[] = [];
	private musicEnabled = gameStore.getState().musicEnabled;

	constructor() {
		this.waitForGesture();
		gameStore.subscribe((state) => {
			const enabled = state.musicEnabled;
			if (enabled === this.musicEnabled) return;
			this.musicEnabled = enabled;
			this.syncMusicState(enabled);
		});
		weatherRuntime.onChange(() => this.applyAmbience());
	}

	private waitForGesture() {
		const unlock = () => {
			this.unlocked = true;
			document.removeEventListener('pointerdown', unlock);
			document.removeEventListener('keydown', unlock);
			if (this.pendingMusic !== null) {
				this.playMusic(this.pendingMusic);
				this.pendingMusic = null;
			}
			if (this.pendingBed !== null) {
				this.playBed(this.pendingBed);
				this.pendingBed = null;
			}
			if (this.pendingAmbient.length > 0) {
				this.setAmbientSounds(this.pendingAmbient);
				this.pendingAmbient = [];
			}
		};
		document.addEventListener('pointerdown', unlock);
		document.addEventListener('keydown', unlock);
	}

	/** Sets the map's bed and one-shots. Call wherever a chunk is populated. */
	setAmbience(ambience: MapAmbience) {
		this.ambience = ambience;
		this.applyAmbience();
	}

	/** Picks the bed and one-shot pool for the current weather; unchanged layers keep playing. */
	private applyAmbience() {
		const raining = weatherRuntime.weather === Weather.RAIN;
		const { bed, sounds } = pickAmbience(this.ambience, raining);
		this.playMusic(this.ambience.ambientMusic ?? null);
		this.playBed(bed);
		this.setAmbientSounds(sounds);
	}

	// --- Bed layer (loops forever, under the music) ---

	/** Sets the looping bed (null stops it), fading the old one out and the new one in. */
	private playBed(path: string | null) {
		if (!this.unlocked) {
			this.pendingBed = path;
			return;
		}
		if (this.bed?.path === path) return;
		if (this.bed) {
			const outgoing = this.bed.howl;
			outgoing.fade(this.getHowlVolume(outgoing), 0, MUSIC_FADE_MS);
			outgoing.once('fade', () => {
				if (this.bed?.howl !== outgoing) outgoing.stop();
			});
			this.bed = null;
		}
		if (!path) return;
		const howl = this.getOrLoad(path);
		this.bed = { path, howl };
		howl.loop(true);
		if (!howl.playing()) {
			howl.volume(0);
			howl.play();
			const seekRandom = () => {
				const dur = howl.duration();
				if (dur > 0) howl.seek(cosmeticRandom() * dur);
			};
			if (howl.state() === 'loaded') seekRandom();
			else howl.once('load', seekRandom);
		}
		howl.fade(
			this.getHowlVolume(howl),
			this.musicEnabled ? BED_VOLUME : 0,
			MUSIC_FADE_MS,
		);
	}

	// --- Music layer (loops forever) ---

	/**
	 * Sets the map's looping ambient track (null stops music). Crossfades in only if no
	 * higher-priority override is currently playing.
	 */
	private playMusic(path: string | null) {
		if (!path) {
			this.pendingMusic = null;
			this.stopMusic();
			return;
		}
		if (!this.unlocked) {
			this.pendingMusic = path;
			return;
		}
		if (this.musicAmbient?.path === path) return;

		this.stopMusic();
		const howl = this.getOrLoad(path);
		this.musicAmbient = { path, howl, priority: MusicPriority.AMBIENT };

		if (!this.current || this.current.priority <= MusicPriority.AMBIENT) {
			debugRuntime.log(`[MusicSystem] Playing music: ${path}`);
			this.crossfadeTo(this.musicAmbient);
		}
	}

	stopMusic() {
		if (this.musicAmbient) {
			if (this.current === this.musicAmbient) {
				this.fadeOutCurrent();
			}
			this.musicAmbient = null;
		}
	}

	/** Takes over the music layer with a higher-priority track (combat, boss). */
	playOverride(path: string, priority: MusicPriority) {
		if (this.current?.path === path && this.current.priority === priority)
			return;

		const howl = this.getOrLoad(path);
		const track: MusicTrack = { path, howl, priority };
		this.crossfadeTo(track);
	}

	/** Ends an override and restores the map's ambient track, if one is set. */
	stopOverride() {
		if (this.current && this.current.priority > MusicPriority.AMBIENT) {
			this.fadeOutCurrent();
			if (this.musicAmbient) {
				this.crossfadeTo(this.musicAmbient);
			}
		}
	}

	/**
	 * Silences every music layer — map track, any active override, and the ambient one-shots.
	 * For leaving gameplay entirely (quit, death → main menu): `playMusic(null)` only clears the
	 * map track, so a boss/combat override would otherwise keep playing over the title screen.
	 */
	stopAll() {
		this.ambience = {};
		this.pendingMusic = null;
		this.pendingAmbient = [];
		this.pendingBed = null;
		this.playBed(null);
		this.musicAmbient = null;
		this.fadeOutCurrent();
		this.stopAmbientSounds();
	}

	// --- Ambient sound layer (intermittent random playback) ---

	/** Replaces the ambient one-shot pool and restarts the random schedule. */
	private setAmbientSounds(paths: string[]) {
		if (!this.unlocked) {
			this.pendingAmbient = paths;
			return;
		}
		this.stopAmbientSounds();
		this.ambientSounds = paths;
		if (this.musicEnabled && paths.length > 0) {
			this.scheduleNextAmbient();
		}
	}

	stopAmbientSounds() {
		if (this.ambientTimer !== null) {
			clearTimeout(this.ambientTimer);
			this.ambientTimer = null;
		}
		this.ambientSounds = [];
	}

	private scheduleNextAmbient() {
		if (!this.musicEnabled) return;
		const delay =
			AMBIENT_INTERVAL_MIN +
			cosmeticRandom() * (AMBIENT_INTERVAL_MAX - AMBIENT_INTERVAL_MIN);
		this.ambientTimer = setTimeout(() => {
			this.playRandomAmbient();
			if (this.musicEnabled && this.ambientSounds.length > 0) {
				this.scheduleNextAmbient();
			}
		}, delay);
	}

	private playRandomAmbient() {
		if (!this.musicEnabled || this.ambientSounds.length === 0) return;
		const path =
			this.ambientSounds[
				Math.floor(cosmeticRandom() * this.ambientSounds.length)
			];
		debugRuntime.log(`[MusicSystem] Playing ambient sound: ${path}`);
		const howl = new Howl({
			src: [resolveAssetPath(path)],
			volume: AMBIENT_VOLUME,
			loop: false,
		});
		// One-shot: Howler retains every constructed Howl in its global registry, so an
		// ambient that is never unloaded leaks its decoded buffer for the whole session.
		// Release it once it finishes (or fails to load) — nothing reuses this instance.
		howl.once('end', () => howl.unload());
		howl.once('loaderror', () => howl.unload());
		howl.play();
		if (debugRuntime.overlayEnabled) {
			const showWhenReady = () =>
				SoundDebugHUD.show(
					path,
					(howl.duration() || DEBUG_AMBIENT_FALLBACK_SECONDS) * 1000,
				);
			if (howl.state() === 'loaded') showWhenReady();
			else howl.once('load', showWhenReady);
		}
	}

	// --- Internals ---

	/**
	 * Fades the current track out while fading the new one in. New tracks start at a
	 * random seek position so re-entering a map doesn't always replay the same intro.
	 */
	private getHowlVolume(howl: Howl): number {
		return (howl as unknown as { _volume?: number })._volume ?? 0;
	}

	private crossfadeTo(track: MusicTrack) {
		if (this.current && this.current !== track) {
			const outgoing = this.current;
			outgoing.howl.fade(this.getHowlVolume(outgoing.howl), 0, MUSIC_FADE_MS);
			outgoing.howl.once('fade', () => {
				if (this.current !== outgoing) {
					outgoing.howl.stop();
				}
			});
		}

		track.howl.loop(true);
		if (!track.howl.playing()) {
			track.howl.volume(0);
			track.howl.play();
			const seekRandom = () => {
				const dur = track.howl.duration();
				if (dur > 0) track.howl.seek(cosmeticRandom() * dur);
			};
			if (track.howl.state() === 'loaded') seekRandom();
			else track.howl.once('load', seekRandom);
			if (debugRuntime.overlayEnabled) {
				const showWhenReady = () =>
					SoundDebugHUD.show(track.path, DEBUG_TRACK_DISPLAY_MS);
				if (track.howl.state() === 'loaded') showWhenReady();
				else track.howl.once('load', showWhenReady);
			}
		}
		track.howl.fade(
			this.getHowlVolume(track.howl),
			getMusicPlaybackVolume(),
			MUSIC_FADE_MS,
		);
		this.current = track;
	}

	private syncMusicState(enabled: boolean) {
		if (this.bed)
			this.bed.howl.fade(
				this.getHowlVolume(this.bed.howl),
				enabled ? BED_VOLUME : 0,
				MUSIC_FADE_MS,
			);
		if (!enabled) {
			if (this.current) {
				this.current.howl.fade(
					this.getHowlVolume(this.current.howl),
					0,
					MUSIC_FADE_MS,
				);
			}
			if (this.musicAmbient && this.musicAmbient !== this.current) {
				this.musicAmbient.howl.fade(
					this.getHowlVolume(this.musicAmbient.howl),
					0,
					MUSIC_FADE_MS,
				);
			}
			if (this.ambientTimer !== null) {
				clearTimeout(this.ambientTimer);
				this.ambientTimer = null;
			}
			return;
		}
		if (this.current) {
			this.current.howl.fade(
				this.getHowlVolume(this.current.howl),
				getMusicPlaybackVolume(),
				MUSIC_FADE_MS,
			);
		} else if (this.musicAmbient) {
			this.crossfadeTo(this.musicAmbient);
		}
		if (this.ambientSounds.length > 0) {
			this.scheduleNextAmbient();
		}
	}

	private fadeOutCurrent() {
		if (!this.current) return;
		const outgoing = this.current;
		outgoing.howl.fade(this.getHowlVolume(outgoing.howl), 0, MUSIC_FADE_MS);
		// Guarded like crossfadeTo's: a fade cut short by a newer one never emits, so this listener
		// can instead fire on the *fade-in* of a track re-selected within the fade window (a boss
		// re-noticing the player right after losing them) and would stop it mid-fight.
		outgoing.howl.once('fade', () => {
			if (this.current !== outgoing) outgoing.howl.stop();
		});
		this.current = null;
	}

	private getOrLoad(path: string): Howl {
		let howl = this.cache.get(path);
		if (!howl) {
			howl = new Howl({
				src: [resolveAssetPath(path)],
				volume: 0,
				loop: true,
				onloaderror: () => {
					console.warn(`[MusicSystem] Failed to load: ${path}`);
				},
			});
			this.cache.set(path, howl);
		}
		return howl;
	}
}
