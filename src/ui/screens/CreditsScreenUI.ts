import { Action, getScrollDirectionForKey } from '../../components/Input';
import { MenuNavigation } from '../components/MenuNavigation';
import type { Screen } from '../ScreenManager';
import { ScreenId, screenManager } from '../ScreenManager';
import {
	ButtonVariant,
	menuEntryHtml,
	uiPx,
	uiPxValue,
} from '../styles/SharedStyles';
import { injectBunkerStyles, windowHtml } from '../styles/BunkerStyles';
import {
	injectScrollBarStyles,
	scrollBarHtml,
	syncScrollBarToPane,
} from '../components/ScrollBar';
import { UILayer } from '../Layers';
import { GAME_VERSION } from '../../constants';

/**
 * CreditsScreenUI — static attribution text. Same panel/background treatment as SaveDataScreenUI.
 *
 * Reached from the title screen, so Back returns there. The list is long, so the arrow keys
 * scroll it (as on the guide screen) and the cursor stays on Back.
 *
 * The audio lists below are copied by hand from the `<name>-license.txt` beside each file under
 * `src/assets/sfx/` — that file is the source of truth. Adding a sound means adding its license
 * file and, for anything not CC0, its line here.
 *
 * Licenses:
  ----
  CC0 (Public Domain): You can use, change, and sell these assets without any credit or money paid.
  CC-BY (Attribution): You can use and sell these assets, but you must write the creator's name in your game credits.
 */

/** One arrow press scrolls the credits this far, in UI units. */
const SCROLL_STEP_U = 60;

enum CreditLicense {
	CC0 = 'CC0',
	CC_BY_3 = 'CC BY 3.0',
	CC_BY_4 = 'CC BY 4.0',
}

/** Every recording one author contributed to the game's sound, under one license. */
interface SoundCredit {
	author: string;
	license: CreditLicense;
	works: string[];
}

/** Kevin MacLeod (incompetech.com), all CC BY 4.0 — credited in his requested wording below. */
const MUSIC_TRACKS = ['Wounded', 'Grave Matters', 'Hero Theme'];

const SOUND_CREDITS: SoundCredit[] = [
	{
		author: 'Alex Kingsley (@alexyquest)',
		license: CreditLicense.CC_BY_4,
		works: ['"Rat Scurry"'],
	},
	{
		author: 'Benboncan',
		license: CreditLicense.CC_BY_4,
		works: ['"Carrion Crows.wav"'],
	},
	{
		author: 'Blender Foundation (apricot.blender.org)',
		license: CreditLicense.CC_BY_3,
		works: ['"sfx_throw" (Yo Frankie!)'],
	},
	{ author: 'DrMrSir', license: CreditLicense.CC_BY_4, works: ['"Roll.wav"'] },
	{
		author: 'For_Creators',
		license: CreditLicense.CC_BY_4,
		works: ['"Korean deer sounds"'],
	},
	{
		author: 'Frostnox',
		license: CreditLicense.CC_BY_4,
		works: [
			'"Mummy Zombie Groan 2"',
			'"Mummy Zombie Hurt 2"',
			'"Mummy Zombie Hurt 1"',
			'"Mummy Zombie Death 1"',
		],
	},
	{
		author: 'ajhartman42295',
		license: CreditLicense.CC0,
		works: ['"50 cal shot.wav"'],
	},
	{
		author: 'araneses',
		license: CreditLicense.CC0,
		works: ['"MUS136_YSwanson+ARaneses_Week2 Foot Drag.wav"'],
	},
	{ author: 'Archos', license: CreditLicense.CC0, works: ['"Slime 27.wav"'] },
	{
		author: 'areniporgen',
		license: CreditLicense.CC0,
		works: ['"Magnum Research Desert Eagle"'],
	},
	{ author: 'Ashtalon', license: CreditLicense.CC0, works: ['"sigh.wav"'] },
	{
		author: 'Aurelon',
		license: CreditLicense.CC0,
		works: ['"Bones and Flesh movement"'],
	},
	{
		author: 'bbrocer',
		license: CreditLicense.CC0,
		works: ['"Unzip Zip with metal zipper sound.wav"'],
	},
	{
		author: 'Ben Jaszczak et al. (Still North Media)',
		license: CreditLicense.CC0,
		works: [
			'The Free Firearm Sound Library, "Walther PPQ" (X_31P)',
			'The Free Firearm Sound Library, "Winchester Model 12" (K_17P)',
			'The Free Firearm Sound Library, "AR-15" (D_32P)',
			'The Free Firearm Sound Library, "Ruger Mark III" (R_30P)',
		],
	},
	{
		author: 'BenjaminNelan',
		license: CreditLicense.CC0,
		works: ['"Door Locked"'],
	},
	{
		author: 'bittermelonheart',
		license: CreditLicense.CC0,
		works: ['"clicking shut"'],
	},
	{
		author: 'bowlingballout',
		license: CreditLicense.CC0,
		works: ['"1970 VW Bug trunk lid 3.wav"', '"PVC Rocket Cannon_2.mp3"'],
	},
	{
		author: 'Breviceps',
		license: CreditLicense.CC0,
		works: [
			'"Unfold a map"',
			'"Paper"',
			'"Dinosaur falls to the ground"',
			'"Drink / Drinking liquid"',
			'"Opening the sarcophagus"',
			'"Video Game SFX - Drowning sound"',
		],
	},
	{
		author: 'bruno.auzet',
		license: CreditLicense.CC0,
		works: ['"soft rain drops.wav"'],
	},
	{
		author: 'cabled_mess',
		license: CreditLicense.CC0,
		works: ['"Typewriter snippet 02"'],
	},
	{
		author: 'colorsCrimsonTears',
		license: CreditLicense.CC0,
		works: ['"Splash"'],
	},
	{
		author: 'Coniela',
		license: CreditLicense.CC0,
		works: ['"Syringe single pop.m4a"'],
	},
	{
		author: 'craigsmith',
		license: CreditLicense.CC0,
		works: ['"R13-32-Horse in Tall Grass.wav"'],
	},
	{
		author: 'Darsycho',
		license: CreditLicense.CC0,
		works: [
			'"troll-idle-noises" from Big Scary Troll Sounds',
			'"troll-roars" from Big Scary Troll Sounds',
		],
	},
	{ author: 'DasWaff', license: CreditLicense.CC0, works: ['"Giant step"'] },
	{
		author: 'daytripper',
		license: CreditLicense.CC0,
		works: ['"TollBell.wav"'],
	},
	{
		author: 'deleted_user_2104797',
		license: CreditLicense.CC0,
		works: ['"Metal & concrete.wav"'],
	},
	{
		author: 'egomassive',
		license: CreditLicense.CC0,
		works: ['"Smash.ogg"', '"Stone.ogg"', '"Thud.ogg"'],
	},
	{ author: 'elliotlp', license: CreditLicense.CC0, works: ['"Open Toolbox"'] },
	{
		author: 'Fantozzi',
		license: CreditLicense.CC0,
		works: [
			'"Fantozzi-StoneL2" from Fantozzi\'s Footsteps (Grass/Sand & Stone)',
		],
	},
	{ author: 'Flamiffer', license: CreditLicense.CC0, works: ['"Dungeon Air"'] },
	{
		author: 'florianreichelt',
		license: CreditLicense.CC0,
		works: ['"Remove the cap of a marker"'],
	},
	{
		author: 'gchase',
		license: CreditLicense.CC0,
		works: ['"Room_Tone_Ambience_Medium_Control_Low_Hum.wav"'],
	},
	{
		author: 'GirlWithSoundRecorder',
		license: CreditLicense.CC0,
		works: ['"Creaking Tree in Liwa Forest"'],
	},
	{
		author: 'IanStarGem',
		license: CreditLicense.CC0,
		works: ['"whisper.wav"'],
	},
	{
		author: 'hetsumani',
		license: CreditLicense.CC0,
		works: ['"Man making drown noises"'],
	},
	{
		author: 'iwanPlays',
		license: CreditLicense.CC0,
		works: ['"Bricks/Stones/Rocks/Gravel Falling"'],
	},
	{
		author: 'jameswrowles',
		license: CreditLicense.CC0,
		works: ['"Large Bolt Cutter"'],
	},
	{
		author: 'j1987',
		license: CreditLicense.CC0,
		works: ['"water_bottle_emerge.wav"'],
	},
	{
		author: 'janbezouska',
		license: CreditLicense.CC0,
		works: ['"Soft Neutral Wind"'],
	},
	{
		author: 'Kenney',
		license: CreditLicense.CC0,
		works: [
			'"click3" from UI Audio',
			'"switch16" from UI Audio',
			'"beltHandle1" from RPG Audio',
			'"dropLeather" from RPG Audio',
			'"footstep04" from RPG Audio',
			'"impactPunch_medium_000" from Impact Sounds',
		],
	},
	{ author: 'JustInvoke', license: CreditLicense.CC0, works: ['"Splat"'] },
	{
		author: 'kevinkace',
		license: CreditLicense.CC0,
		works: ['"Barrel Break 1.wav"'],
	},
	{ author: 'kijjaz', license: CreditLicense.CC0, works: ['"bubbles-03.aif"'] },
	{
		author: 'Kinoton',
		license: CreditLicense.CC0,
		works: ['"Pigeon, Flies Away, Flapping Wings"', '"Whoosh #1"'],
	},
	{
		author: 'korry999',
		license: CreditLicense.CC0,
		works: ['"buckle clipping.wav"'],
	},
	{
		author: 'kvgarlic',
		license: CreditLicense.CC0,
		works: [
			'"Hot summer woods hawk Deer snort Little Grassy RTR Trail July 2 2025"',
		],
	},
	{
		author: 'kyles',
		license: CreditLicense.CC0,
		works: [
			'"metal crank groan.flac"',
			'"door metal big heavy close kinda slam thud echo offmic.wav"',
			'"water sewer trickle stream.flac"',
		],
	},
	{
		author: 'LeMudCrab',
		license: CreditLicense.CC0,
		works: ['"Grenade Launcher"'],
	},
	{ author: 'LilMati', license: CreditLicense.CC0, works: ['"Page Turn 01"'] },
	{
		author: 'Lunardrive',
		license: CreditLicense.CC0,
		works: ['"Drip.wav"', '"Metal Door Slam_SoundSmith.wav"'],
	},
	{
		author: 'magnuswaker',
		license: CreditLicense.CC0,
		works: ['"Gore Impact - LOT OF HEART"', '"Explosion 1"'],
	},
	{
		author: 'mccormick_iain',
		license: CreditLicense.CC0,
		works: ['"Glass Break 1.wav"'],
	},
	{
		author: 'MrFossy',
		license: CreditLicense.CC0,
		works: [
			'"Voice_AdultMale_PainGrunts_16.wav"',
			'"Voice_AdultMale_DeathScream_09.wav"',
		],
	},
	{
		author: 'msantoro11',
		license: CreditLicense.CC0,
		works: ['"Deer Meewing 01.wav"'],
	},
	{
		author: 'NachtmahrTV',
		license: CreditLicense.CC0,
		works: ['"Opening Door squeak"'],
	},
	{
		author: 'newagesoup',
		license: CreditLicense.CC0,
		works: ['"quick-rip-tear-cardboard-box.wav"'],
	},
	{ author: 'nigelcoop', license: CreditLicense.CC0, works: ['"crow.wav"'] },
	{ author: 'nilbul', license: CreditLicense.CC0, works: ['"Water splash"'] },
	{
		author: 'nioczkus',
		license: CreditLicense.CC0,
		works: ['"1911 Reload"', '"Holster Pistol"'],
	},
	{
		author: 'Nox_Sound',
		license: CreditLicense.CC0,
		works: [
			'"Ambiance_Fire_Bushes_Loop_Stereo.wav"',
			'"Weapon_Revolver_DryFire_Mono.wav"',
			'"Foley_Object_Toolbox_Metal_Drop_Mono.wav"',
			'"Explosion_Debris_Short_Stereo.wav"',
		],
	},
	{
		author: 'OwlStorm',
		license: CreditLicense.CC0,
		works: ['"Blanket Movement 4"'],
	},
	{
		author: 'pagancow',
		license: CreditLicense.CC0,
		works: ['"dorm door opening.wav"'],
	},
	{
		author: 'PaulMorek',
		license: CreditLicense.CC0,
		works: ['"SZ_Zombies_05.wav"', '"SZ_Zombies_06.wav"'],
	},
	{
		author: 'qubodup',
		license: CreditLicense.CC0,
		works: [
			'"Pulling and Releasing Barrett M82A1 Charging Handle to Load Round 1"',
			'"Short Dog Bark"',
			'"Malinois Dog Barking Growling in Play"',
			'"Dog Teeth Clattering Clicking"',
			'"Malinois Dog Whining"',
			'"Dog Running Past"',
			'"M-327 Mortar Shots.flac"',
			'"Explosion"',
			'"Cannon Shot"',
			'"Explosive.flac"',
		],
	},
	{
		author: 'Reitanna',
		license: CreditLicense.CC0,
		works: [
			'"ratty squeaks.wav"',
			'"gurgling.wav"',
			'"burp31.wav"',
			'"disgusting cough.wav"',
			'"burp29.wav"',
			'"gurgle.wav"',
		],
	},
	{
		author: 'richwise',
		license: CreditLicense.CC0,
		works: ['"Soft rain on a tile roof"'],
	},
	{
		author: 'Rizzard',
		license: CreditLicense.CC0,
		works: ['"Dropping Chain - Sound Effect"'],
	},
	{
		author: 'Rudmer_Rotteveel',
		license: CreditLicense.CC0,
		works: ['"Velcro Pull 01"'],
	},
	{
		author: 'RutgerMuller',
		license: CreditLicense.CC0,
		works: [
			'"Squeaking Metal Closet Door in Basement 3.aif"',
			'"Metal Radiator Tapped Deep.aif"',
		],
	},
	{
		author: 'schafferdavid',
		license: CreditLicense.CC0,
		works: ['"windy rain.wav"'],
	},
	{
		author: 'scorpion67890',
		license: CreditLicense.CC0,
		works: [
			'"Decayed Zombie Alive 1"',
			'"Decayed Zombie Alive 3"',
			'"Decayed Zombie Hurt 1"',
			'"Decayed Zombie Death 1"',
			'"Decayed Zombie Alert"',
		],
	},
	{
		author: 'SecureSubset',
		license: CreditLicense.CC0,
		works: ['"Tape Bandages Rip"'],
	},
	{
		author: 'sgossner',
		license: CreditLicense.CC0,
		works: ['"Organ - quiet - C2 (NT5_PedalQuiet_064_rr1.wav)" (VSCO 2 CE)'],
	},
	{
		author: 'silencyo',
		license: CreditLicense.CC0,
		works: ['"Silencyo_RAIN_NIGHT_Village_Drips_Courtyard.aif"'],
	},
	{
		author: 'soundsandrebounds',
		license: CreditLicense.CC0,
		works: ['"Lake Woods Night Bullfrog Cricket Wind Rustling 6 Minutes.wav"'],
	},
	{
		author: 'spookymodem',
		license: CreditLicense.CC0,
		works: ['"Falling Bones.wav"'],
	},
	{
		author: 'SypherZent',
		license: CreditLicense.CC0,
		works: ['"Basic Melee Swing / Miss / Whoosh"'],
	},
	{
		author: 'TheWAVLab',
		license: CreditLicense.CC0,
		works: ['"CardboardBoxes_02.wav"'],
	},
	{
		author: 'tmkappelt',
		license: CreditLicense.CC0,
		works: ['"Velcro_fast.aif"'],
	},
	{
		author: 'Tonmeister88',
		license: CreditLicense.CC0,
		works: ['"AMB_Wind_Howling_empty Church close to window_48kHz.wav"'],
	},
	{
		author: 'tonsil5',
		license: CreditLicense.CC0,
		works: [
			'"Zombie Growl 1.wav"',
			'"Zombie Hit 1.wav"',
			'"Zombie Hit 2.wav"',
			'"Zombie Pain 2.wav"',
		],
	},
	{
		author: 'uwesoundboiz',
		license: CreditLicense.CC0,
		works: ['"fizzy water bottle open 001.WAV"'],
	},
	{
		author: 'VSokorelos',
		license: CreditLicense.CC0,
		works: ['"Cardboard Box Drop.wav"'],
	},
	{
		author: 'wadaltmon',
		license: CreditLicense.CC0,
		works: ['"Bite (Apple)"'],
	},
	{
		author: 'wjl',
		license: CreditLicense.CC0,
		works: ['"Short-Fireball-Woosh.flac"'],
	},
	{
		author: 'worthahep88',
		license: CreditLicense.CC0,
		works: ['"Single Rock hitting wood 2.wav"'],
	},
	{
		author: 'xUMR',
		license: CreditLicense.CC0,
		works: ['"thunder.rumble.ogg"'],
	},
];

/** The credit text is plain data, but titles carry quotes and ampersands. */
function escapeHtml(text: string): string {
	return text
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;');
}

function soundCreditHtml(credit: SoundCredit): string {
	return (
		`<p><span class="credits-author">${escapeHtml(credit.author)}</span>` +
		` — ${escapeHtml(credit.works.join(', '))} <span class="credits-license">(${credit.license})</span></p>`
	);
}

export class CreditsScreenUI implements Screen {
	readonly id = ScreenId.CREDITS;
	private overlay: HTMLDivElement;
	private nav = new MenuNavigation();
	private scrollHandler: ((e: KeyboardEvent) => void) | null = null;

	constructor() {
		injectBunkerStyles();
		injectScrollBarStyles();
		this.overlay = document.createElement('div');
		this.overlay.id = 'credits-screen';
		// Deliberately NO .ui-screen fade-in: this is a base screen, and a base switch has
		// nothing behind it — fading in reveals the empty page for the fade's duration. See
		// .ui-screen in ui-styles.ts.
		this.overlay.className = 'ui-panel';
		this.overlay.style.display = 'none';
		this.injectStyles();
		(document.getElementById('game-container') || document.body).appendChild(
			this.overlay,
		);

		this.overlay.innerHTML = `
      <div class="credits-layout">
        ${windowHtml({
					title: 'Credits',
					extraClass: 'credits-window',
					body: `
        <div class="credits-content">
        <p class="credits-version">${GAME_VERSION}</p>
        <p>(c) Spencer Lepine 2026</p>
        <h3 class="section-title">Music</h3>
        <p>${MUSIC_TRACKS.map((t) => `"${escapeHtml(t)}"`).join(', ')}<br>Kevin MacLeod (incompetech.com)<br>
          Licensed under Creative Commons: By Attribution 4.0<br>http://creativecommons.org/licenses/by/4.0/</p>
        <p>Original score<br>Spencer Lepine</p>
        <h3 class="section-title">Sound</h3>
        ${SOUND_CREDITS.map(soundCreditHtml).join('\n        ')}
        <h3 class="section-title">Art</h3>
        <p>Rodent sprites by Tuomo Untinen (Reemax) & Jordan Irwin (AntumDeluge), CC BY 3.0</p>
        </div>
        ${scrollBarHtml()}`,
				})}
        <div class="ui-menu">
          ${menuEntryHtml({ label: 'Back', data: { action: 'back' }, variant: ButtonVariant.BACK })}
        </div>
      </div>
    `;

		this.overlay
			.querySelector('[data-action="back"]')
			?.addEventListener('click', () => this.goBack());
	}

	private goBack() {
		screenManager.switchTo(ScreenId.TITLE);
	}

	show() {
		this.overlay.style.display = 'flex';
		// Arrows scroll the list, so they must not also step the cursor.
		this.nav.attach(this.overlay, {
			onBack: () => this.goBack(),
			arrowKeysStepCursor: false,
		});
		const pane = this.overlay.querySelector(
			'.credits-content',
		) as HTMLElement | null;
		if (!pane) return;
		const bar = this.overlay.querySelector(
			'.ui-scrollbar',
		) as HTMLElement | null;
		pane.scrollTop = 0;
		if (bar) syncScrollBarToPane(bar, pane);
		this.scrollHandler = (e: KeyboardEvent) => {
			const direction = getScrollDirectionForKey(e.code);
			if (!direction) return;
			e.preventDefault();
			const step = uiPxValue(SCROLL_STEP_U);
			pane.scrollTop += direction === Action.DOWN ? step : -step;
			if (bar) syncScrollBarToPane(bar, pane);
		};
		window.addEventListener('keydown', this.scrollHandler);
	}

	hide() {
		this.nav.detach();
		if (this.scrollHandler) {
			window.removeEventListener('keydown', this.scrollHandler);
			this.scrollHandler = null;
		}
		this.overlay.style.display = 'none';
	}

	private injectStyles() {
		const style = document.createElement('style');
		style.textContent = `
      #credits-screen {
        position: fixed;
        inset: 0;
        z-index: ${UILayer.SCREEN};
        display: flex;
        align-items: center;
        justify-content: center;
        font-family: var(--font-game);
        color: var(--ui-text);
      }
      /* Window above, Back below; the column fits the 500u-tall phone budget, and the window's
         list scrolls internally rather than overflowing. */
      .credits-layout {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: var(--ui-space-lg);
        width: 100%;
        max-width: ${uiPx(640)};
        max-height: calc(100vh - ${uiPx(32)});
        padding: var(--ui-space-lg);
        box-sizing: border-box;
      }
      .credits-window {
        width: 100%;
        flex: 1 1 auto;
        min-height: 0;
      }
      .credits-window .ui-window__body {
        flex: 1 1 auto;
        flex-direction: row;
        min-height: 0;
      }
      .credits-content {
        flex: 1 1 auto;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: var(--ui-space-lg);
        min-height: 0;
        overflow-y: auto;
        scrollbar-width: none;
      }
      .credits-content::-webkit-scrollbar {
        display: none;
      }
      .credits-content p {
        margin: 0;
        font-size: var(--ui-font-body);
        letter-spacing: 0.08em;
        color: var(--ui-text-secondary);
        text-align: center;
        overflow-wrap: break-word;
      }
      /* A stencil label between two rule lines — lighter than a plate, so the window's plate
         stays the only title. */
      .credits-content .section-title {
        display: flex;
        align-items: center;
        gap: var(--ui-space-md);
        align-self: stretch;
        margin-top: var(--ui-space-md);
        padding: 0;
        font-size: var(--ui-font-body);
        font-weight: normal;
        color: var(--ui-text-accent);
        letter-spacing: 0.12em;
      }
      .credits-content .section-title::before,
      .credits-content .section-title::after {
        content: '';
        flex: 1;
        height: var(--ui-line);
        background: var(--ui-inner-line);
      }
      .credits-author {
        color: var(--ui-text);
      }
      .credits-license {
        color: var(--ui-text-muted);
      }
      .credits-content .credits-version {
        font-size: var(--ui-font-caption);
        color: var(--ui-text-muted);
      }
    `;
		document.head.appendChild(style);
	}
}
