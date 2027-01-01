import type { Lang } from "@/lib/i18n/translations";
import type { Bloc } from "./articles";

/**
 * LE CORPS DES ARTICLES, TRADUIT.
 *
 * `articles.ts` porte la version FRANÇAISE, qui reste la source : c'est elle qu'on écrit
 * d'abord, elle qui cite les sources, et elle qui sert de repli. Ce fichier ne contient
 * QUE des traductions de textes déjà écrits là-bas.
 *
 * ── LE MÉCANISME, ET POURQUOI IL EST FAIT AINSI ──────────────────────────────
 * La traduction est PARTIELLE À DESSEIN, et le type le dit (`Partial`). Un article non
 * traduit dans une langue s'affiche en français, avec un bandeau qui le signale au
 * lecteur DANS SA LANGUE. On ne bloque donc jamais la publication d'un article français
 * en attendant ses quatre traductions, et on n'affiche jamais du français sans prévenir.
 *
 * ⚠️ NE JAMAIS AJOUTER UNE ENTRÉE VIDE OU APPROXIMATIVE POUR « FAIRE COMPLET ». Une
 * entrée présente ici fait DISPARAÎTRE le bandeau : le lecteur croira lire un texte
 * relu. Mieux vaut l'absence, qui est honnête, qu'une traction bâclée qui ne se voit pas.
 *
 * ⚠️ Les SOURCES ne se traduisent pas : un titre de publication scientifique se cite
 * dans sa langue d'origine, sans quoi le lecteur ne le retrouve pas. Elles restent donc
 * dans `articles.ts` et sont partagées par toutes les langues.
 *
 * ⚠️ Les CHIFFRES issus des publications doivent rester IDENTIQUES d'une langue à
 * l'autre. Une traduction qui arrondit ou « adapte » un chiffre sourcé le transforme en
 * chiffre inventé — c'est exactement ce que ce blog a passé une journée à retirer.
 */

export type TraductionArticle = {
  chapo: string;
  blocs: Bloc[];
  avertissement?: string;
};

/** langue → slug → texte traduit. Partiel : ce qui manque retombe sur le français. */
export const ARTICLES_I18N: Partial<Record<Lang, Record<string, TraductionArticle>>> = {
  en: {
    "seuil-lactique-pourquoi-le-coach-le-vise": {
      chapo:
        "Your plan says \"threshold pace\", \"sub-threshold\", \"zone 2\". Behind those words lies a physiological boundary, twenty-five ways of defining it, and a precise reason why your plan targets it.",
      avertissement:
        "A maximal exercise test, with or without lactate sampling, is not a trivial exercise, and this article is no substitute for medical advice. If you have a history of heart problems, if you are coming back after a long break, or if intense effort brings on chest pain, faintness or unusual breathlessness, talk to a doctor before scheduling threshold sessions.",
      blocs: [
        {
          h: "The threshold is two breakpoints, not one",
          p: [
            "The review by Faude and colleagues (2009) gives the framework for it: the aerobic-anaerobic transition. During an incremental test, blood lactate rises exponentially, and two breakpoints follow one another.",
            "The first is the intensity at which lactate begins to rise above its baseline value. The second is the highest intensity at which production and elimination remain in equilibrium — the maximal lactate steady state, or MLSS. Its abstract does not settle which of the two deserves the name \"threshold\": it presents them as the two bounds of a single transition.",
            "That same review located 25 different threshold concepts, sorted into three families: those that fix an arbitrary blood lactate value, those that look for the first rise above baseline, and those that aim at the MLSS or at a distinct change in slope. \"Your threshold\", then, is first of all one definition out of twenty-five. In Pacevo, the vocabulary is settled by the code: the first threshold bounds easy endurance, the second gives the pace of threshold sessions.",
          ],
        },
        {
          h: "Why the threshold, and at which distances",
          p: [
            "Because the blood lactate response predicts performance well — but not at every distance. The review by Denadai and Greco (2022) sorts them out. In well-trained runners of homogeneous level, over 1500 m it is the velocity associated with VO2max that \"seems\" to predict performance best, not lactate; over 3000 m, that velocity and the blood lactate response together.",
            "For the long events — 5000 m, 10,000 m, marathon, ultramarathon — the authors hedge: the blood lactate response \"seems\" to be the main predictor. And in the same abstract they state a limit that tempers the previous sentence: for the 800 m and for the ultramarathon, no body of evidence is accumulating in homogeneous groups of well-trained runners.",
            "The link with \"the threshold\" runs through there: thresholds are derived from that curve, as Faude recalls. And across 32 studies examining the relationship between thresholds and endurance performance, the overwhelming majority report strong linear correlations, and particularly for running.",
          ],
        },
        {
          h: "Why not simply a percentage of max heart rate",
          p: [
            "That is the question put by the review of Jamnick and colleagues (2020), and its answer is harsh. Prescribing intensity from a fixed percentage of a maximal anchor — VO2max, HRmax, the maximum work rate of an incremental test — has little merit for provoking the disturbances specific to a given exercise domain. That review covers exercise in general, not only running.",
            "What it retains, cautiously: there is \"some evidence\" supporting the validity of the first lactate threshold, the gas exchange threshold and the ventilatory threshold for separating the moderate domain from the heavy domain. For the next boundary, the one separating heavy from severe, it judges the evidence weak for most commonly used methods, with the exception of critical power and critical speed.",
            "Keep the conclusion as it stands: percentages of a maximum come off badly, and for the upper boundary only critical power and critical speed escape that verdict — the latter being the one Pacevo uses as its measured threshold. The review states its limit: an acute response does not settle what the long-term adaptations will be, and training studies are needed to decide.",
          ],
        },
        {
          h: "A boundary researchers do not place in the same spot",
          p: [
            "If you are after a single value, the literature will not give you one. The article by Jones and colleagues (2019) examines the two candidates for the title of maximal metabolic steady state: MLSS and critical power, often treated as synonymous.",
            "They are not. Methodological differences mean MLSS falls at a somewhat lower power or running speed, and that exercise at critical power is sustainable for no more than roughly 20 to 30 minutes. The authors argue the opposite of the common view: it is MLSS, as defined, that underestimates the actual maximal metabolic steady state.",
            "\"Your\" threshold pace, then, has no single value: it depends on the method, and two recognised methods do not land in the same place.",
          ],
        },
        {
          h: "How the people who do this for a living train",
          p: [
            "The systematic review by Casado and colleagues (2022) gathered ten articles on highly trained and elite middle- and long-distance runners. The dominant pattern there is pyramidal: volume decreases from zone 1 — at or below the first threshold — towards zone 2, between the two thresholds, then towards zone 3, above the second.",
            "Note how those zones are bounded: by the two thresholds, ventilatory or lactate (2 and 4 mmol/L). In those studies of elite runners, sessions at the second threshold and sessions in zone 3 were each used at least once per week.",
            "The review notes that marathoners lean pyramidal and 1500 m runners lean polarized. Its conclusion, though, is a recommendation, not an observation: traditional periodization on a hard day, easy day basis, and a shift from pyramidal — used in the preparatory and precompetitive periods — towards polarized in competition.",
          ],
        },
        {
          h: "What the studies do not show",
          p: [
            "The superiority of one distribution over another is far less established than you hear. The meta-analysis by Silva Oliveira and colleagues (2024) pools 17 studies and 437 participants to compare the polarized distribution with the others.",
            "Its positive result is narrow: an advantage on VO2peak, a standardized mean difference of 0.24 (95% CI: 0.01 to 0.48), and only in interventions shorter than twelve weeks (0.40) and in highly trained athletes (0.46).",
            "On the rest, nothing demonstrated. Time trial: -0.01 (-0.28 to 0.25). Time to exhaustion: 0.30 (-0.20 to 0.79). Speed or power at the second threshold: 0.04 (-0.21 to 0.29). Anyone selling you a distribution as a secret is selling you something other than the literature.",
          ],
        },
        {
          h: "What Pacevo does with the threshold",
          p: [
            "The app does not manufacture your threshold for want of a measurement. Measurement comes before estimation: a lactate test you enter drives your paces for 180 days; failing that, the critical velocity from intervals.icu, fitted to your actual efforts; and only failing that, 86% of your maximal aerobic speed.",
            "Threshold volume is accumulated below it: long blocks are held about 8 seconds per kilometre slower than threshold pace, and only the short intervals touch the real threshold. The double threshold — two sessions on the same day — is offered only from 90 km per week and four years of running.",
            "Lastly, the threshold doubles as a diagnosis: if your critical velocity falls below 86% of your maximal aerobic speed, where the plan expects 88 to 92%, it ranks the threshold among your limiting factors — plenty of engine, not yet the ability to hold it. And when a lactate test is in force, easy pace stays at least 10 seconds per kilometre below the first threshold. These margins, floors and percentages are house guardrails: they come from the code, not from the publications cited.",
          ],
        },
      ],
    },
    "courir-dans-le-froid-et-la-nuit": {
      chapo:
        "Over a marathon, air temperature weighs more than any other climatic parameter, and it is above the optimum that speeds fall and withdrawal rates rise. The cold side, it does not describe. What it does document in winter lies elsewhere: your airways, and, once darkness falls, being recognised by a driver.",
      avertissement:
        "This article discusses exercise-induced asthma and the airways. It is neither a diagnostic tool nor a substitute for medical advice. A cough that settles in after cold-weather runs, a wheeze or breathing discomfort during effort should be shown to a doctor, and treatment is decided with them — not with a blog article.",
      blocs: [
        {
          h: "What temperature actually does to a race",
          p: [
            "Let us start with what the literature measures. The study by El Helou and colleagues (2012) analysed 1,791,972 finisher performances across six major European and American marathons between 2001 and 2010, recording temperature, humidity, dew point, pressure and four pollutants.",
            "Their conclusion: it is air temperature that weighs most on running capacity, and the relationship follows a quadratic model. There is therefore an optimal temperature, specific to each performance level, above which speed falls and withdrawals rise.",
            "Mind what it does not say. Its abstract describes the degradation only ABOVE the optimum. Yet an optimum implies that speed also falls below it: that cold side, the abstract neither describes nor quantifies. So do not conclude that cold has no effect on your pace. The two subjects specific to winter lie elsewhere: what you breathe, and the way you are seen.",
          ],
        },
        {
          h: "Cold, dry air and your airways",
          p: [
            "First, an order of magnitude. The systematic review by Rodriguez Bauza and Silveyra (2020) pools 60 studies covering 7,501 adult athletes and reports a 23% prevalence of exercise-induced bronchoconstriction — nearly one athlete in four.",
            "Its abstract says nothing about cold or about running: it reports a prevalence among athletes. Take from it that the ground is there, nothing more — it is the next publication that makes the link with winter.",
            "The review by Hanstock and colleagues (2020) names the culprit. Asthma is described there as the \"occupational disease\" of cross-country skiers, acknowledged in the 1990s and attributed to repeated exposure to cold AND DRY air, at high ventilation rates.",
            "Two words in that sentence matter. DRY air, on the same footing as cold air: degrees are not the only thing at work. And the ventilation RATE, which the abstract ties to the cold. The illustration is ours, not the study's: an easy jog at 2 °C does not ventilate like 6×1000 m at −5 °C.",
          ],
        },
        {
          h: "What a mask changes, with the numbers",
          p: [
            "A heat-and-moisture-exchanging device is worn over the mouth. Stenfors and colleagues (2022) tested one in a randomised cross-over design on 23 trained, healthy people at −15 °C: 30 minutes of warm-up, then a 4-minute self-paced maximal time trial.",
            "The post-exercise drop in forced expiratory volume in one second is markedly smaller with the device: −0.5% (standard deviation 1.9) versus −2.7% (2.7) without, p = 0.002. Club cell protein, measured in plasma, rises by a median of 27% (interquartile 9 to 38) with the mask, against 121% (55 to 162) without, p < 0.001.",
            "Airway and general symptoms were also reduced, in healthy subjects. Gauge the reach of this: the trial tests one specific device, at −15 °C, on a four-minute maximal effort. It says nothing about a neck gaiter, nor about an easy outing at 3 °C.",
          ],
        },
        {
          h: "At night: being visible is not being recognised",
          p: [
            "Wood, Tyrrell and Carberry (2005) had 10 younger and 10 older drivers drive a closed circuit at night: four pedestrian outfits, two headlamp beam settings, glare or no glare. The instruction: report as soon as you recognise someone.",
            "In the most challenging condition — low beams, black clothing, glare — drivers recognised only 5% of pedestrians; with retroreflective markings depicting the motion of the body and no glare, 100%. Mean recognition distances, in the absence of glare, run from 0.0 m (older drivers, low beam, black clothing) to 220 m (younger drivers, high beam, the so-called biomotion configuration). Zero metres means what it says.",
            "Wood's review (2023) explains why. Markings placed on the MOVEABLE JOINTS create a sense of biological motion that makes a PERSON perceptible, and at far greater distances than the same markings placed on the torso, as on a high-visibility vest. The benefit holds in cluttered environments, under glare, and for drivers of different ages and visual characteristics.",
            "A yellow vest says \"something is shining\". Markings on what bends say \"a human being is moving there\" — the image is ours. This work deals with pedestrians and cyclists, not runners: the transposition is ours too. Put your retroreflective material on the joints that MOVE, not on the torso alone.",
          ],
        },
        {
          h: "What the studies do not show",
          p: [
            "The mask is not a demonstrated preventive measure IN HEALTHY ATHLETES. Hanstock notes that these devices prevent exercise-induced bronchoconstriction in people who already have the condition; their preventive value in healthy athletes remains to be established, and the trial's authors say so themselves. What is measured there is an acute response after a single bout of exercise.",
            "The literature has in fact described this problem better than it has solved it: Hanstock notes that more than 25 years after this occupational disease was acknowledged, the prevalence of asthma among Scandinavian skiers is unchanged.",
            "Finally, the distances above come from a closed circuit and hold for that protocol. The 2023 review also covers open-road studies, and cyclists and roadworkers as much as pedestrians.",
          ],
        },
        {
          h: "What Pacevo does with cold",
          p: [
            "Below 20 °C, the coach applies no HEAT penalty to your pace, and above 5 °C it attaches no temperature note to your session at all: you will see nothing, and that is normal. Between 0 and 5 °C a note appears — a longer, covered warm-up. Below 0 °C it changes in nature: 20 minutes of warm-up minimum, no short intervals from cold, and a warning about the airways in dry, freezing weather.",
            "A precautionary rule, not a measurement: none of the publications cited here quantifies the warm-up that protects.",
            "These thresholds apply to the day's forecast MAXIMUM temperature, not to the temperature at the hour you run: a night run at 2 °C, on a day that climbed to 9 °C, will get no cold note.",
            "Cold itself does not move a session. The plan only shifts a quality session for a gain of at least 10 s/km, at most two days later, and it computes that cost by ADDING heat and wind. Below 20 °C heat contributes nothing; a cold AND windy day, however, can cross the threshold — that will be the wind, not the thermometer.",
            "There is finally a seasonal correction on your heart rate zones. When the week's forecast where you run averages below 8 °C and the app finds no heart rate peak from the same period last year, it lowers by 5 bpm the max HR reference used to compute them — never below a rate actually reached in the past six weeks.",
            "That 5 comes from none of the publications above, and it has to be said: it is a cautious estimate, replaced by the heart rate peak of a winter already on record.",
            "What it does not do: it has no idea whether you run in the dark. Nothing your watch sends up tells it the light was gone, so no visibility instruction will come out of the plan.",
          ],
        },
      ],
    },
    "deficit-energetique-relatif-reds-coureur": {
      chapo:
        "The most important subject on this blog, and the least told. When what you eat no longer covers what you spend, performance isn't the first thing to go — bone, hormones and immunity are.",
      avertissement:
        "This article describes a recognised medical syndrome. It is neither a diagnostic tool nor a substitute for consultation. If you recognise yourself in several of the signs described, talk to a doctor or a sports dietitian — and if your relationship with food is a source of distress, to a mental health professional.",
      blocs: [
        {
          h: "What we are talking about",
          p: [
            "Since 2014 the International Olympic Committee has published a consensus on what it now calls REDs — Relative Energy Deficiency in Sport. The 2023 version is the current reference, and it is explicit: the problem is not weight, it is ENERGY AVAILABILITY.",
            "Energy availability is what remains for the body to live on once training is paid for. A runner can eat a lot and be in deficit if they train more; another can eat little and be fine if they run little. The number on the scale says nothing about any of this.",
            "That is why the syndrome also affects men, and athletes of perfectly ordinary weight. The image of the emaciated runner is an image, not a criterion.",
          ],
        },
        {
          h: "What it damages, in order",
          p: [
            "The body does not stop all at once: it shuts functions down by order of priority, and performance is not the first sacrificed. The IOC consensus describes impairment across multiple systems.",
            "Bone first, and it is the costliest: mineral density degrades, and stress fractures follow. Repeated stress fractures in an otherwise serious runner should raise the question of intake, not only of volume.",
            "Hormones next. In women, amenorrhoea — the absence of periods — is the most visible sign, and it is never normal in an athlete. In men, lowered testosterone is quieter but no less real.",
            "Then immunity, sleep, mood, the ability to recover. At that stage the athlete trains just as much and improves less and less — and their usual conclusion is that they aren't doing enough.",
          ],
        },
        {
          h: "The signs that should alert you",
          p: [
            "Stagnation or regression despite maintained training. Repeated bone injuries. Unusual sensitivity to cold. Sleep degrading for no reason. Reduced libido. In women, irregular or absent periods.",
            "None of these proves anything on its own — all have other possible causes. It is their ACCUMULATION in someone who trains a lot and eats little that should lead to a consultation.",
            "A common trap: heart rate variability and resting heart rate can stay acceptable for a long time. A watch does not detect this syndrome, and the absence of an alert on a dashboard is not a green light.",
          ],
        },
        {
          h: "The particular case of intentional weight loss",
          p: [
            "Wanting to lose weight through running is legitimate, and many do so without trouble. The risk does not come from the intention but from the RATE: it is a deficit too large, held too long, alongside a rising training load, that tips into REDs.",
            "Hence two simple rules. A deficit is opened slowly, and never during a hard training block or just before a race. And there is a floor below which losing more brings nothing to performance and costs health.",
          ],
        },
        {
          h: "What Pacevo does with this subject",
          p: [
            "The app's weight-loss mode is built on this logic rather than on rate of loss alone. The daily deficit is capped, the targeted loss is bounded as a percentage of body weight per week, and the calculation stops at a floor — maintenance is imposed below a body mass index of 21.",
            "Weight tracking, expenditure tracking and protein tracking are kept separate from the deficit itself, so that an athlete can weigh themselves without that mechanically triggering a restriction.",
            "None of this replaces a professional. What software can do is refuse to propose what would be unreasonable — and that is already a lot, because a frustrated runner's first reflex is to do more and eat less.",
          ],
        },
      ],
    },
    "renforcement-courir-plus-vite-sans-courir": {
      chapo:
        "It is one of the best-established links in the endurance literature, and it is the session almost everyone skips. What it improves, what it doesn't, and what it looks like for a runner.",
      blocs: [
        {
          h: "What the reference review says",
          p: [
            "Richard Blagrove's systematic review published in Sports Med in 2018 examined the effect of strength training on the physiological determinants of middle- and long-distance running performance. Its conclusion is clear: strength work improves running economy without degrading maximal oxygen uptake.",
            "Running economy is the energy cost of a given pace. Two runners with the same VO2max don't run the same time if one spends less to travel at the same speed. It is a performance lever in its own right, and a more accessible one than VO2max once you have a few years of training behind you.",
            "A second, less visible effect: strength work acts on tolerance to repeated loading. A runner who absorbs better trains more consistently, and consistency does more for progression than any isolated session.",
          ],
        },
        {
          h: "What it is not",
          p: [
            "It is not aesthetic bodybuilding, and the fear of \"bulking up\" is misplaced: heavy loads at low repetitions mainly develop neural drive.",
            "Nor is it a substitute for running. Strength work is added to a running plan, it does not replace it — and it certainly doesn't replace easy aerobic running.",
            "Finally, it is not a guarantee against injury. Load progression, sleep, history and terrain also count. Strength is one factor among others, simply one of the easiest to add.",
          ],
        },
        {
          h: "What it actually looks like",
          p: [
            "One or two sessions a week are enough, and they are short. The essentials come down to a few movements on the posterior chain and the foot-ground contact: squat, lunge, Romanian deadlift, step-up, and unilateral work — running is an exercise on one leg at a time.",
            "Two placement rules avoid most of the trouble. Don't put a heavy strength session the day before a quality session. And place it AFTER a run in the day rather than before, so you don't run on already-emptied legs.",
            "During high-load periods the session stays but gets lighter. Deleting it entirely through the eight hardest weeks means losing the adaptation exactly when it protects most.",
          ],
        },
        {
          h: "The trail case",
          p: [
            "Downhill, the muscle brakes while lengthening — a particularly traumatic mode of contraction, and it is what produces wooden quads the next day.",
            "This is where strength work becomes specific: eccentric work, and above all descents in training. No gym replaces having descended, several times, what the race will ask you to descend.",
          ],
        },
        {
          h: "Where it is in the app",
          p: [
            "Pacevo integrates strength work into the programme rather than leaving it aside: the strength guide is reachable from the training area, and the coach's context plans one to two sessions per week when building the plan.",
            "The strength session is not pushed to the watch — the watch receives running sessions. That is a limit of the sync chain, not an oversight.",
          ],
        },
      ],
    },
    "cycle-menstruel-et-entrainement-ce-que-dit-la-meta-analyse": {
      chapo:
        "Many apps sell periodisation built around the cycle. The reference meta-analysis is considerably more cautious than that pitch, and that caution is itself the most useful information.",
      avertissement:
        "This article summarises general scientific literature. Absent, very painful or very heavy periods are not a training matter but a medical one.",
      blocs: [
        {
          h: "What the meta-analysis found",
          p: [
            "Kelly McNulty and colleagues published a systematic review with meta-analysis in Sports Med in 2020 on the effect of menstrual cycle phase on exercise performance in eumenorrheic women — that is, with regular cycles and no hormonal contraception.",
            "Their conclusion has two parts, and the second matters as much as the first. There is an effect of cycle phase on performance, but it is of SMALL magnitude. And the quality of available studies is generally low, which demands caution in interpretation.",
            "Above all, between-individual variability is considerable. What the cycle does to one athlete does not predict what it does to another, and that is why a general rule like \"push in the follicular phase, ease off in the luteal\" is often wrong.",
          ],
        },
        {
          h: "Why rigid periodisation misses the point",
          p: [
            "Calendar-based periodisation assumes two things: that your cycle is regular, and that your response resembles the average. Both assumptions are fragile, and the second is contradicted by the observed variability.",
            "It also has a cost: giving up a quality session on principle for part of every month removes a non-trivial share of the year's hard work. On the basis of an effect the literature calls small, that is a bad trade.",
            "Add that many women use hormonal contraception, which changes the picture — the meta-analysis cited concerns specifically women without hormonal contraception, and a separate review looked at oral contraceptives.",
          ],
        },
        {
          h: "What works better: observe rather than assume",
          p: [
            "The defensible approach is individual. Note, cycle after cycle, where the bad sessions fall, the heavy-leg feelings, sleep and appetite. After a few months a pattern appears — or doesn't, and that is an answer too.",
            "If it appears, the adjustment follows YOUR pattern, not a population average. And it often bears less on cancelling a session than on moving it forty-eight hours.",
            "Two practical points sit outside the performance debate and deserve treatment in their own right: iron, whose requirements are increased by menstrual losses, and painful symptoms, which are a medical matter and not a training plan.",
          ],
        },
        {
          h: "The link with REDs",
          p: [
            "One point is not a nuance but an alarm: absence of periods in an athlete is never normal. It is one of the most visible signs of the relative energy deficiency described by the IOC consensus.",
            "The shortcut \"I train a lot, that's why\" is widespread and wrong. A cycle that disappears is a signal to bring to a doctor, not an adaptation to training.",
          ],
        },
        {
          h: "What Pacevo offers, and what it doesn't do",
          p: [
            "The app allows cycle tracking to be enabled: the phase then enters the coach's context on the same footing as sleep, heart rate variability or load, and weighs on how intensity is distributed.",
            "It is off by default, deliberately. It is intimate health data, and nothing justifies collecting it from someone who has not explicitly asked for it.",
            "What the app does not do: decide for you that a phase is bad. It crosses the information with the rest, and the calendar explains its decision — which leaves you free to contradict it, and that is the point.",
          ],
        },
      ],
    },
    "ia-coach-ce-quun-humain-ne-fait-pas": {
      chapo:
        "Algorithms and coaches are usually presented as a choice you have to make. The real dividing line isn't intelligence — it's how often each one looks. Here is what each sees, and what neither of them sees.",
      blocs: [
        {
          h: "What a coach does that no program replaces",
          p: [
            "A coach reads a face. They hear in one sentence that the breakup, the house move or the sleepless night weigh more than the training load. They know that an athlete who says \"I'm fine\" after a threshold session is lying half the time, and they know which half.",
            "They also carry a long view. They decide that a season will be sacrificed for the next one, that a goal is premature, that this one matters because it matters to you — and that a motivated athlete absorbs what a resigned one refuses. None of that can be derived from a series of measurements.",
            "Finally, they adjust live. A climb harder than expected, a group going out too fast, a calf that tightens at the third kilometre: they change the session on the spot, with what they see.",
          ],
        },
        {
          h: "What a program does that no coach can",
          p: [
            "It looks every night. Not on Monday evening over the phone: every night, and after every session. That is the only difference that truly matters, and it is structural — a coach following thirty athletes cannot re-read thirty sleep curves each morning, however good they are.",
            "It doesn't get tired and has no ego. It doesn't overrate the session it prescribed itself, doesn't remember the last good workout better than the three average ones, and has no pride to defend when the data contradicts the plan.",
            "It computes over windows no memory holds. Chronic load builds over weeks; the ratio between recent load and baseline load reads over a rolling month. These are moving averages: they are calculated, not intuited.",
          ],
        },
        {
          h: "The dividing line: frequency, not intelligence",
          p: [
            "A coach observes in episodes — a session, a call, a message. A program observes continuously, but only sees what is measured. The first has context and few data points; the second has many data points and no context.",
            "That is why the opposition is badly framed. The question isn't \"who decides better\" but \"who sees what, and how often\". A plan that only moves once a week ignores, by construction, whatever happened on Tuesday evening.",
          ],
        },
        {
          h: "What it changes in a real week",
          p: [
            "Take an ordinary week. Tuesday, threshold session run as planned. Wednesday, short night and heart rate variability well below baseline. Thursday, a quality session was on the schedule.",
            "Without daily re-reading, Thursday holds: it was written on Sunday. With daily re-reading, it is eased off, and the quality moves to Saturday, once the indicators have recovered. The week's volume barely changes; its distribution does — and distribution is what decides wear.",
            "This logic — steering the progression of load rather than its raw quantity — sits at the heart of Tim Gabbett's work on the training-injury paradox: it is often the rapid increases in load, more than high load itself, that expose the athlete.",
          ],
        },
        {
          h: "The limit, and it has to be said",
          p: [
            "A program decides from what it measures. What it doesn't measure doesn't exist for it: a pain that is starting, a bereavement, mental load at work, a shoe at the end of its life. It will never see them, and no future version will either, as long as they don't pass through a sensor.",
            "The indicators themselves call for caution. Martin Buchheit has shown that heart-rate-derived measures don't all tell the same story depending on context, timing and type of effort: an isolated value means nothing — it's the trend that informs.",
            "The honest conclusion is therefore not \"the algorithm replaces\". It is: it looks every day at what a human can only look at intermittently, and it understands nothing of what a human grasps at a glance. The runner who improves is the one who gives each what it does well.",
          ],
        },
      ],
    },
    "semi-en-moins-de-1h45-construire-le-plan": {
      chapo:
        "1h45 over a half marathon means holding 4:59 per kilometre for 21.1 km. Here is where each session of a build towards that time comes from, and why most of the work happens at a much slower pace.",
      blocs: [
        {
          h: "What the time demands, arithmetically",
          p: [
            "105 minutes for 21.0975 km works out at 4:59 per kilometre, a little over 12 km/h. That isn't an opinion, it's a division — and it is the only number in this article that describes a performance.",
            "The difficulty isn't reaching that pace: many runners hold it over 5 km. It is holding it for an hour and three quarters, which is a problem of endurance far more than of speed.",
          ],
        },
        {
          h: "Why most of the volume is run slowly",
          p: [
            "This is the most counter-intuitive part of the build, and the one most often skipped. Stephen Seiler described what endurance athletes at the top level actually do: the vast majority of their volume sits at low intensity, and only a small fraction at high intensity. What is called polarised distribution.",
            "Intuition says the opposite: if I want to run fast, I run fast. The problem is that intensity costs recovery. Running every outing at moderately hard pace produces a permanently moderately tired runner, who never recovers enough to do a real quality session.",
            "In practice, easy running must be genuinely easy: a pace where you can speak in full sentences. If you have to break off to breathe, you are going too fast.",
          ],
        },
        {
          h: "The threshold session, the heart of the build",
          p: [
            "Threshold is roughly the pace you can hold for about an hour in competition. For a half targeted at 1h45, it is logically a little faster than race pace itself.",
            "It is trained in blocks — long intervals of several minutes with short recoveries — rather than continuously, which lets you accumulate time at that intensity without the session becoming unmanageable.",
            "Higher-intensity work has its place too. Jan Helgerud's work comparing training formats showed that high-intensity intervals improve maximal oxygen uptake more than moderate continuous training. But it is a seasoning, not the dish.",
          ],
        },
        {
          h: "The long run",
          p: [
            "It builds what fast sessions don't: the capacity to keep going. It is run easy, and its duration matters more than its distance — it is the time spent on your feet that produces the adaptation.",
            "A useful variation late in the build is to finish part of it at target pace. That teaches you to find that pace on already-tired legs, which is exactly the situation at the 15th kilometre.",
          ],
        },
        {
          h: "The taper",
          p: [
            "The final weeks cut volume while keeping touches of intensity. The aim is to arrive with positive freshness: recent load comes down, underlying condition stays.",
            "The classic mistake is trying to catch up. A big session ten days before the start catches nothing up — it only degrades the freshness you have just built.",
          ],
        },
        {
          h: "What moves the plan along the way",
          p: [
            "A plan written eight weeks ahead assumes the eight weeks will unfold as planned. They never do: a hard week at work, a cold, a sleepless night, unexpected heat.",
            "That is where daily re-reading of the indicators earns its place. In Pacevo, the quality session moves or is eased off when freshness and heart rate variability say so, and the calendar explains the decision. The week's volume barely moves; its distribution moves a lot.",
          ],
        },
      ],
    },
    "body-battery-basse-faut-il-courir": {
      chapo:
        "An indicator at its lowest in the morning is neither a green light nor a red one: it is a question. Here are the three things that let you answer it, and the one case where the answer is no without discussion.",
      avertissement:
        "This article is about training, not medicine. Fatigue that persists for weeks, pain, unusual breathlessness or a lastingly elevated resting heart rate are reasons to see a doctor, whatever numbers a watch displays.",
      blocs: [
        {
          h: "What the indicator measures — and what it doesn't",
          p: [
            "Body Battery is a proprietary Garmin metric. It is not a direct measurement: it is a composite, computed from heart rate variability, estimated stress, activity and sleep. Other brands offer equivalents under other names, built differently.",
            "The consequence matters: such a score does not measure your muscular fatigue. It reflects the state of your autonomic nervous system as an algorithm infers it from wrist sensors. Your legs have nothing to do with it.",
            "That is why it can be low while you feel good, and fine while you ache. Both situations are normal and neither is a fault of the watch.",
          ],
        },
        {
          h: "First question: is it a day, or a trend?",
          p: [
            "An isolated value says almost nothing. These indicators vary a lot from day to day within the same person, and Martin Buchheit reminds us that heart-rate-derived measures must be read in context and as a trend, never in isolation.",
            "A low morning after a late evening or a hard session the day before is expected — it is even a sign the measurement works. Three or four low mornings in a row with nothing to explain them is a different message.",
          ],
        },
        {
          h: "Second question: why is it low?",
          p: [
            "The algorithm does not know the cause. Lack of sleep, the start of an infection, alcohol, a room too warm, jet lag, a difficult week at work: all produce the same low number.",
            "Sleep deserves its own place. Hugh Fullagar's review on the subject shows that sleep deprivation affects exercise performance and cognitive function — and running tired also degrades alertness, which matters on technical trail or in traffic.",
            "If the cause is identifiable and one-off, it has a treatment: sleep. If it isn't, or if it looks like the start of an illness, the session is not the priority.",
          ],
        },
        {
          h: "Third question: which session was planned?",
          p: [
            "This is the question people forget, and it is the most useful. \"Should I run?\" has no general answer; \"should I do THIS session?\" does.",
            "An easy forty-minute run asks almost nothing of the nervous system, and many runners feel better after than before. A threshold or VO2max session, on the other hand, requires being in a state to absorb it — doing it on an already-mobilised body produces a mediocre session AND a longer recovery.",
            "So the right decision is rarely binary. It almost always means keeping the run and changing its intensity, or moving the quality by two days.",
          ],
        },
        {
          h: "The one case where it's no",
          p: [
            "Fever, diffuse aching, sore throat, swollen glands: you don't run, whatever the indicator says. This is not about performance but about risk — intense effort during an infection is not harmless.",
            "Outside that situation, a low indicator is an invitation to ease off, not a ban. And if doubt persists for several days, it is a doctor who decides, not a watch.",
          ],
        },
        {
          h: "What Pacevo does with it",
          p: [
            "These values come up through intervals.icu and feed the rolling plan. When they drop as a trend, the quality session is eased off or postponed, and the calendar writes down why.",
            "But the app only has access to what passes through a sensor. It does not know you are coming down with something, nor that the week has been brutal at work. On that, your judgement comes before its own.",
          ],
        },
      ],
    },
    "choisir-son-premier-ultra-ce-qui-distingue-les-epreuves": {
      chapo:
        "This article used to be titled \"the French trails not to miss in 2026\": a dated list that would be wrong within six months. Here instead are the criteria that decide whether a race suits you — and those don't expire.",
      blocs: [
        {
          h: "Distance is the worst criterion",
          p: [
            "Two 80 km races have almost nothing in common if one has 1,500 m of climbing and the other 5,000. Elevation decides the time on your feet, the share of hiking, the demand of the descents — and it is the descent, not the climb, that destroys quads.",
            "A more useful marker than distance alone is the ratio of climbing to kilometres. Beyond a certain average gradient you are no longer really running: you hike fast uphill and absorb downhill. Neither better nor worse, but it requires a different build.",
            "Second marker: the cut-off time set by the organiser. It tells you which population the race is aimed at, far better than the number of kilometres.",
          ],
        },
        {
          h: "Cut-offs, the constraint discovered too late",
          p: [
            "Most ultras impose passing times at intermediate points. Being stopped at an aid station because you are ten minutes late is the most common failure — and the most avoidable.",
            "They are read before entering, not the night before. Compare them to your real pace in the mountains, not your road pace: the gap between the two is considerable, and that is where optimistic projections break.",
          ],
        },
        {
          h: "Night changes everything",
          p: [
            "As soon as a race runs into the night it becomes a different exercise: degraded alertness, terrain harder to read, cold, and a sleep management problem that doesn't exist on a shorter format.",
            "A first ultra that finishes before dark is a more reasonable progression than a night format at the same distance. If night is unavoidable, rehearse it — at least one long run with a headlamp.",
          ],
        },
        {
          h: "Self-sufficiency and aid stations",
          p: [
            "Some races feed you often and generously; others impose long stretches of self-sufficiency, sometimes in water. Mandatory kit follows from that, and it weighs.",
            "This information is in the rules. Reading it also means anticipating what you will carry — and therefore what you must have tested on long runs.",
          ],
        },
        {
          h: "Qualification systems",
          p: [
            "Several major races don't accept direct entry. The UTMB circuit, for instance, uses a performance index computed from runners' results, and qualification stones earned on labelled races to enter the lottery for certain events.",
            "These are official schemes whose terms change from year to year. The only authoritative source is the organiser's site: consulting it before building a season calendar avoids discovering in January that you needed to start the previous year.",
          ],
        },
        {
          h: "How to use this in practice",
          p: [
            "Pacevo's calendar lists upcoming races with their distance, date and entry link. Choosing a race as your goal aligns the build with its date.",
            "But the app does not read the rules for you. Elevation, cut-offs, self-sufficiency and qualification are checked on the organiser's site — they are the ones who commit, not us.",
          ],
        },
      ],
    },
    "coach-vocal-en-course-ce-que-ca-change": {
      chapo:
        "The real problem in a race isn't speed: it is pacing. What a voice in your ear changes, what it cannot know, and why it helps most when you are tired.",
      blocs: [
        {
          h: "The problem it addresses",
          p: [
            "Chester Abbiss and Paul Laursen described the pacing strategies adopted in competition and how they weigh on the result. The general conclusion of that literature is consistent: how effort is distributed matters, and starting too fast is the most costly error.",
            "The problem is that a runner perceives their own pace poorly, and increasingly poorly as they tire. Perceived effort rises while speed falls — so at the exact moment you slow down, it feels like you are speeding up.",
          ],
        },
        {
          h: "What a screen doesn't solve",
          p: [
            "A watch already shows pace. But reading it means looking down, focusing, and above all comparing that number to a target you are holding in your head — three operations that become expensive at the 30th kilometre.",
            "Worse: instant pace fluctuates a lot, especially in cities or under tree cover where the satellite signal degrades. A runner correcting on every fluctuation produces an accordion race, more tiring than a steady pace.",
          ],
        },
        {
          h: "What the Ghost Runner announces",
          p: [
            "At the start, a voice reminds you of the time you are aiming for and the pace to hold. Then, at each kilometre, it tells you whether you are on target, ahead or behind, and by how many seconds.",
            "That gap is what helps you decide. \"5:12\" still needs a calculation; \"twenty seconds behind\" is clear straight away, even when you are tired. The estimated finish time is shown on the phone screen: the voice does not say it.",
            "And because it is audio, it requires neither looking away nor breaking your stride.",
          ],
        },
        {
          h: "Its limits, and they are real",
          p: [
            "It doesn't know the terrain. A climb legitimately slows the pace; the announcement of a gap is not a signal to accelerate there, unless you want to burn your legs in a hill.",
            "It doesn't know your legs either. It compares a speed to a goal; it has no idea your quad has been complaining for ten minutes. The goal you set at the start can become the wrong goal mid-race, and that is yours to decide.",
            "Finally, running with an earpiece means still hearing what surrounds you. On open roads, one ear only — and on some races, earphones are banned by the rules.",
          ],
        },
        {
          h: "When it helps most",
          p: [
            "On long efforts at target pace, where the drift is slow and therefore invisible from the inside. On a first attempt at a given time, when the feel isn't calibrated yet. And in training, to learn what the target pace actually feels like.",
            "On short intervals, by contrast, it adds nothing: the efforts are too brief for a per-kilometre announcement to exist.",
          ],
        },
      ],
    },
    "ravitaillement-marathon-quoi-quand-combien": {
      chapo:
        "Carbohydrate recommendations during exercise are the subject of a fairly stable consensus in the literature. Here is what it says, where the numbers come from, and why the most important point isn't the quantity but training your gut.",
      avertissement:
        "This article summarises general recommendations drawn from scientific publications. It does not replace the advice of a doctor or dietitian, particularly in case of digestive disorder, diabetes, pregnancy or ongoing treatment.",
      blocs: [
        {
          h: "Why the subject exists",
          p: [
            "The body stores a limited amount of glycogen — in the liver and in muscle. On a prolonged endurance effort, that reserve becomes the limiting factor well before the muscles themselves. It is the physiological cause of what runners call the wall.",
            "Taking in carbohydrate during effort isn't about \"having energy\" in a vague sense: it is about sparing a reserve you cannot enlarge on the day.",
          ],
        },
        {
          h: "How much: what the consensus says",
          p: [
            "Asker Jeukendrup's synthesis published in Sports Med in 2014 proposes a scale according to the duration of effort rather than a single figure. Around 30 to 60 grams of carbohydrate per hour for an effort of one to two and a half hours; up to about 90 grams per hour beyond that, but under one precise condition, developed just below.",
            "The American College of Sports Medicine joint position statement on nutrition and athletic performance, published in 2016, points the same way and situates these intakes within the athlete's overall diet.",
            "These ranges are deliberately wide. Weight, pace, heat and individual tolerance move the cursor, and the gap between two runners of the same level is considerable.",
          ],
        },
        {
          h: "The condition everyone forgets: two sugars, not one",
          p: [
            "Glucose crosses the intestinal wall through a transporter that saturates — that is what caps absorption around 60 grams per hour. Fructose uses a different transporter, which does not saturate at the same time.",
            "That is why high intakes rely on a glucose-and-fructose mix. Chasing 90 grams an hour with glucose alone will not get it through: the surplus stays in the gut, and that is where the digestive trouble that ruins a finish is born.",
            "Concretely, this means reading the label. A product advertising a two-to-one ratio between glucose and fructose is designed for this; another is not.",
          ],
        },
        {
          h: "When: the race starts before the start",
          p: [
            "In the preceding days, the goal is to line up with full reserves, which means a carbohydrate-rich diet and reduced training volume — the taper counts as much here as the plate.",
            "On the morning, a digestible meal a few hours before the start, made of what you have already tested. This is not the day to try a new bread.",
            "During, the most useful rule is to start early and split it up. Waiting until you are hungry is already too late: gastric emptying takes time, and catching up in one massive intake is exactly what the gut refuses.",
          ],
        },
        {
          h: "Drinking: to thirst, and think about sodium",
          p: [
            "The advice to flood the system has been abandoned. Drinking to thirst remains the safest marker for most runners, and drinking far too much plain water on a long effort exposes you to a real danger — hyponatraemia, a dilution of blood sodium.",
            "In heat, or when you sweat heavily, sodium intake matters as much as the volume of fluid. Most sports drinks contain some; plain water contains none.",
          ],
        },
        {
          h: "The most important point: training your gut",
          p: [
            "The gut adapts to what is regularly asked of it. A runner who never fuels in training and takes in 90 grams an hour on race day exposes their stomach to an unprecedented load at the worst possible moment.",
            "The practical consequence is simple, and the least followed: long runs are where fuelling is tested. Same products, same quantities, same intervals as on the day. The nutrition plan is rehearsed in training, exactly like pace.",
          ],
        },
        {
          h: "After",
          p: [
            "Glycogen replenishment is faster in the hours following effort, which matters when races come back to back, far less when the next one is three weeks away.",
            "For a target race, the real question afterwards isn't the metabolic window: it is letting load come down before starting again.",
          ],
        },
      ],
    },
    "chaussure-de-trail-ce-qui-compte-avant-la-marque": {
      chapo:
        "This article used to promise a \"comparison based on your stride\": it would have meant rating specific models, on criteria we do not measure, and the ranking would be obsolete by the next collection. Here instead are the four parameters that actually decide, and what the literature says about each.",
      blocs: [
        {
          h: "Mass, the only parameter with a clearly established link",
          p: [
            "This is where the data is clearest. Work by Wouter Hoogkamer and colleagues showed that a change in running economy translates directly into distance-running performance — and mass on the feet is one of the simplest levers of that economy.",
            "In practice: a heavier shoe protects more but costs on every stride, and the cost is paid for longer the longer the race. It is a trade-off, not a rule — on broken ground, protection can be worth its weight.",
          ],
        },
        {
          h: "Drop: a lot of talk, little evidence",
          p: [
            "Drop is the height difference between heel and forefoot. It is the most widespread marketing argument, and one of the weakest.",
            "Laurent Malisoux's trial published in the American Journal of Sports Medicine compared shoes of different drops in recreational runners: it did not find an effect of drop on injury risk across the group. In other words, there is no \"correct\" drop that applies to everyone.",
            "The practical consequence is liberating: choose the drop you are used to, and if you want to change, do it gradually — it is the abrupt transition that causes trouble, not the value itself.",
          ],
        },
        {
          h: "Lugs: the terrain decides",
          p: [
            "Deep, widely spaced lugs bite into mud and shed soil; they are uncomfortable and wear fast on dry rock. Low lugs grip stone and roll well on runnable sections; they slip as soon as it gets greasy.",
            "So there is no best outsole, only a best outsole for YOUR usual terrain. A runner on clay forest and one on dry limestone don't have the same need, and no generic test will say so for them.",
          ],
        },
        {
          h: "Cushioning and protection: a question of duration",
          p: [
            "The longer the effort, the more impacts accumulate and the more cushioning counts. On a short, fast format, a low and precise shoe gives better ground feel.",
            "The rock plate isn't judged on comfort but on stones: on rocky terrain, its absence is paid for late in the race, when the sole of the foot stops forgiving.",
          ],
        },
        {
          h: "What matters more than all the rest: the fit",
          p: [
            "The best shoe on paper is useless if it doesn't suit your foot. Forefoot width, heel hold and volume vary enormously between brands — often more than the technical parameters everyone discusses.",
            "The foot swells on a long effort: try at the end of the day, with race socks, and leave room at the front. A shoe that fits perfectly in the shop is a shoe that is too small at the 40th kilometre.",
          ],
        },
        {
          h: "The honest conclusion",
          p: [
            "No ranking can tell you which model to buy, because the two decisive parameters — your terrain and your foot — appear in no test.",
            "What can be done, on the other hand, is tracking wear. Pacevo records mileage per pair: that is a measured fact, not an opinion, and it beats a hunch for deciding when a pair is done.",
          ],
        },
      ],
    },
    "vfc-et-charge-voir-la-fatigue-arriver": {
      chapo:
        "Three curves and one morning measurement. What each says, what it doesn't say, and why it is their crossing — never an isolated value — that lets you ease off before something breaks.",
      blocs: [
        {
          h: "The three curves: what CTL, ATL and TSB mean",
          p: [
            "The model used by most training platforms descends from Eric Banister's work on the response to load. It comes down to three numbers, all derived from the same series of sessions.",
            "Chronic load, often written CTL, is a long moving average — around six weeks. It is your underlying condition: it rises slowly, falls slowly, and represents what your body is used to absorbing.",
            "Acute load, ATL, is the same thing over a short window, around a week. It is your recent fatigue: it climbs fast after a big session and drops fast with rest.",
            "Freshness, TSB, is simply the gap between the two. Negative, you are absorbing more than usual. Positive, you are rested — and that is what you want on race day, not during the build.",
          ],
        },
        {
          h: "Heart rate variability: what it actually measures",
          p: [
            "Heart rate variability, or HRV, does not measure fatigue. It measures the interval between successive beats, which reflects the balance between the two branches of the autonomic nervous system. A low HRV signals that your body is in a mobilised state; it does not say why.",
            "That distinction changes everything in practice. A night of drinking, the start of a cold, a room too warm, jet lag or a frustration at work all lower HRV exactly as a too-hard session does. The measurement is true; the interpretation \"I'm overtrained\" is not.",
            "Second precaution: an isolated value is worth nothing. HRV varies a lot from day to day within the same person. What informs is the gap to YOUR baseline — the average of your recent days — and the direction of the trend. Buchheit insists on this: heart-rate-derived indicators must be read in context, not in isolation.",
          ],
        },
        {
          h: "Why the two have to be crossed",
          p: [
            "Taken separately, the two families of indicators fail in predictable ways.",
            "Load alone knows nothing about your life. It sees that you ran three times this week; it has no idea you slept five hours a night. So it keeps prescribing as if all were well.",
            "HRV alone knows nothing about your training. It sees a low indicator; it cannot distinguish a big week you chose — where negative freshness is normal and wanted — from a drift towards exhaustion.",
            "Crossed, they correct each other. Negative freshness with stable HRV is accepted load: the plan continues. Negative freshness with HRV dropping for several days is a warning: ease off. Low HRV while load is light probably has nothing to do with running.",
          ],
        },
        {
          h: "What Pacevo does with it, concretely",
          p: [
            "These indicators come up from your watch through intervals.icu — sleep, HRV, resting heart rate, the load of each session. With Premium, Pacevo re-reads them every night and after your workouts, and rewrites the rolling seven-day plan when they change.",
            "Easing off doesn't mean deleting the week. In practice, it moves the quality session, shortens its intense portion, or replaces a run with an easy one — volume barely moves, intensity moves a lot.",
            "And the calendar writes down WHY. That is the point that matters most in daily use: a plan you don't understand is a plan you work around. A plan that says \"your variability has been below baseline for three days, the threshold session moves to Saturday\" gets followed.",
          ],
        },
        {
          h: "What it does not do",
          p: [
            "It does not predict an injury. Load progression is one factor among others — biomechanics, terrain, equipment, injury history and sleep all count, and none of that fits into three curves.",
            "It does not replace your judgement. A pain that settles in, a discomfort that changes your stride, a fatigue that persists despite normal indicators: these are reasons to stop, whatever a dashboard says. A model is always right about what it measures and wrong about everything else.",
          ],
        },
      ],
    },
    "courir-par-forte-chaleur-acclimatation-hydratation-allure": {
      chapo:
        "Heat is the only environmental factor that degrades performance and puts life at risk on the same day. Here is what the literature actually measures about acclimation, drinking and pacing — and the places where it does not settle the matter.",
      avertissement:
        "Exertional heat stroke is a medical emergency, not a bad patch. This article is neither a diagnostic tool nor a substitute for medical advice. If you are on medication, recovering from a recent illness, or have already collapsed in the heat, talk to a doctor before training in high temperatures.",
      blocs: [
        {
          h: "What heat actually costs, in figures",
          p: [
            "The women's marathon at the 2019 Doha World Championships is the textbook case: elite athletes, extreme conditions, and a published analysis. The study by Beal and colleagues (2022) describes a race at 32 °C and 74% relative humidity, with a 41% failure rate.",
            "Average pace there drops to 14.82 km/h, against 15.74 km/h at the 2017 London Marathon used as a temperate control (19 °C, 59% humidity). Same level, same distance, almost one kilometre per hour less: in serious heat, the pace you hold is no longer the one your training predicts, and it is not a matter of willpower.",
          ],
        },
        {
          h: "Acclimation: what really moves the line",
          p: [
            "Acclimating means deliberately training in the heat so the body adapts to it. It is the only strategy whose effect on performance has been measured repeatedly, and the meta-analysis by Benjamin and colleagues (2019), pooling 35 studies, gives the magnitudes.",
            "The gain is clearest on time to exhaustion — holding an effort until you can no longer — with an effect size of 0.86 (95% CI: 0.71 to 1.01). On a time trial, that is, on something resembling a race, it falls to 0.49 (0.26 to 0.71); on VO2max, to 0.30 (0.07 to 0.53).",
            "So acclimation clearly improves your tolerance, and more modestly your finish time. Confusing the two leads to overestimating what you will gain on race day.",
          ],
        },
        {
          h: "The dose, and what it changes in the body",
          p: [
            "The systematic review by Kelly and colleagues (2023), which has the rare merit of covering women, quantifies the dose: adaptations are most consistently observed for 451 to 900 cumulative minutes and/or 8 to 14 days, in consecutive rather than spread-out sessions.",
            "What moves: exercise core temperature falls (effect size -0.81), heart rate too (-0.60), skin temperature (-0.64), and sweat rate rises (+0.53). Performance tested in the heat improves with an effect size of 1.00 (0.56 to 1.45).",
            "Plainly: two weeks of runs in the heat, daily or nearly so, before a hot target race. Not three runs spread over a month — regularity is part of the dose.",
          ],
        },
        {
          h: "Drinking: neither at random nor more than needed",
          p: [
            "The American College of Sports Medicine position stand written by Sawka and colleagues (2007) sets the objective: avoid excessive dehydration, which it defines as beyond 2% of body weight lost, and avoid excessive changes in electrolyte balance.",
            "It insists on a point people forget: sweat rate and its salt content vary enormously between individuals, so a drinking plan has to be personalised. Its method is homemade and reliable — weigh yourself before and after a run to estimate your own sweat rate.",
            "Arriving at the start properly hydrated is settled the day before and in the preceding hours, not by the last bottle. And drinking beyond thirst is not extra safety: the same text warns against excessive changes in electrolyte balance.",
          ],
        },
        {
          h: "What the studies do not show",
          p: [
            "The 2% threshold is more debated than it looks. The meta-analysis by Deshayes and colleagues (2022), pooling 16 studies and 147 people, measures the effect of dehydration on perceived exertion: around 0.21 points on the Borg scale per percent of body weight lost (95% CI: 0.12 to 0.31), and a maximum difference of 0.81 points (0.36 to 1.27).",
            "Its authors conclude that the effect is unlikely to be practically meaningful before 3% of body mass lost — and that neither humidity, nor ambient temperature, nor aerobic capacity alters the relationship. So the literature does not speak with one voice on where dehydration starts to cost.",
            "Two further blind spots. The response to acclimation is highly variable: Benjamin's meta-regression shows that induction method, baseline fitness and heat index significantly modify its size. And most of this literature was built on men: that is the reason Kelly's work exists, and it reports that plasma volume does not change significantly in women there.",
          ],
        },
        {
          h: "Pacing: starting slower is not a concession",
          p: [
            "In Doha, Beal's study reports that athletes finishing in positions 1 to 10 started at 93.7% of their personal-best pace, while slower groups started at 96.6%. The best were the most cautious, and they finished ahead.",
            "The same study brings a nuance that must be quoted honestly: up to the 10-kilometre mark, those who finished and those who dropped out were running at the same pace. Starting pace alone does not explain the failures.",
            "For you: decide your pace before you leave, revised downwards, and judge the run by perceived effort rather than by the watch.",
          ],
        },
        {
          h: "The risk no performance justifies",
          p: [
            "The ACSM position stand written by Armstrong and colleagues (2007) defines exertional heat stroke as a rectal temperature above 40 °C accompanied by signs of organ system failure, most frequently central nervous system dysfunction: confusion, incoherent speech, unusual behaviour.",
            "Two things from that text deserve to be known by every runner. It can strike seemingly healthy athletes, including in relatively cool weather. And it is early recognition combined with rapid cooling that reduces severity and mortality.",
            "It also lists the profiles more exposed: not acclimatised, dehydrated, on certain medications, or recovering from a recent illness. Ticking one of those boxes on a scorching day means having nothing to prove that day.",
          ],
        },
        {
          h: "What Pacevo does with heat",
          p: [
            "The app reads the forecast and converts temperature, made worse beyond 70% humidity, into a pace penalty in seconds per kilometre applied to the session's target pace.",
            "It counts the training days actually spent in the heat — not the heatwave days on the calendar — and reduces that penalty from four, then eight, then twelve days: applying the same handicap on the first and the fifteenth day would make someone already adapted run too slowly.",
            "Finally, rather than merely slowing a quality session down, the plan can move it by up to two days if another eligible day costs noticeably less. An interval session whose target pace is destroyed by the heat is no longer the same training.",
          ],
        },
      ],
    },
    "reprendre-apres-une-blessure-progression": {
      chapo:
        "The best-established risk factor in runners is the previous injury: coming back is therefore the moment the next one is decided. Here is what the literature documents about progression — and the numerical rules it does not confirm.",
      avertissement:
        "An injury has to be diagnosed, and this article diagnoses nothing. The principles described here come from studies on populations, not from your case: pain that persists, wakes you at night or changes your gait is a matter for a doctor or a physiotherapist, and a suspected bone stress injury is confirmed on imaging before any return to running.",
      blocs: [
        {
          h: "The previous injury predicts the next one",
          p: [
            "The systematic review by Saragiotto and colleagues (2014) pooled eleven prospective cohorts, that is 4,671 participants, and reviewed 60 predictive factors. Only one stands out clearly: an injury in the previous twelve months, reported by five of the eight studies that investigated it. Nothing else reaches that consistency, not even sex: most of the included studies find no association there.",
            "Coming back is therefore not a formality between two training blocks: it is where your next injury is statistically decided.",
          ],
        },
        {
          h: "The 10% rule was tested. It prevented nothing.",
          p: [
            "You have certainly heard it: never increase your weekly volume by more than 10%. Simple, and evaluated.",
            "The randomised trial by Buist and colleagues (2008) allocated 532 novice runners preparing for a 6.7 km event to either a 13-week graded programme built on that rule or a standard 8-week programme. The incidence of running-related injury: 20.8% in the graded group, 20.3% in the standard group (P = .90).",
            "The systematic review by Damsted and colleagues (2018) found only four eligible articles, and reports no difference between an average weekly increase of 10% and one of 24% (hazard ratio 0.8; 95% CI: 0.6 to 1.3). Its conclusion: the evidence for a link between a sudden change in load and injury is very limited.",
          ],
        },
        {
          h: "What does come through: the big jumps",
          p: [
            "The prospective study by Nielsen and colleagues (2014) followed 874 novice runners wearing a GPS watch for one year; 202 were injured. Each week was classified by distance progression: less than 10% or a decrease, 10 to 30%, more than 30%. No significant difference between the three groups across all injuries.",
            "The signal only appears when seven diagnoses described as distance-related are isolated, among them patellofemoral pain, iliotibial band syndrome and medial tibial stress syndrome: hazard ratio 1.59 (95% CI: 0.96 to 2.66; P = .07) beyond 30% over two weeks, compared with less than 10%. The authors themselves call their work exploratory.",
            "From the outset, the study set apart the injuries it assumed to be related to pace rather than volume: Achilles tendinopathy, plantar fasciitis, tibial stress fracture, and hamstring, iliopsoas and calf injuries. Among the 58 runners concerned, no link with distance progression appears. That is the point of its title: the association, if there is one, depends on the type of injury.",
            "Damsted reports a study in which injured runners had increased their total distance by 86% more (95% CI: 12% to 159%; P = .026) in the week before the injury. It is not the gentle slope that is documented: it is the abrupt jump.",
          ],
        },
        {
          h: "Before the first run back: five boxes to tick",
          p: [
            "The scoping review by George and colleagues (2024) gathered 50 studies on returning to running after a tibial bone stress injury. Thirty-nine are reviews or clinical commentaries: the authors therefore grade their recommendations as level IV evidence.",
            "Five elements are to be settled before reintroducing running: no more bony tenderness, pain-free walking, radiological healing for high-risk sites, strength, functional and loading tests, and the identification of the factors that contributed to the injury. The fifth is the one people skip: coming back without looking for what gave way is running the same experiment again.",
          ],
        },
        {
          h: "Then: walk-run, and distance before speed",
          p: [
            "The same review describes what follows: an individualised, graduated programme, often starting with walk-run intervals, progressing distance ahead of speed, with symptom provocation as a standing criterion.",
            "This is the opposite of what most runners do, resuming at their usual pace over a shorter distance. Pace is what costs tissue the most: it is restored last.",
          ],
        },
        {
          h: "Wait for zero pain? Not always",
          p: [
            "The randomised trial by Silbernagel and colleagues (2007) allocated 38 patients with Achilles tendinopathy, all following the same rehabilitation: nineteen kept running and jumping using a pain-monitoring model, nineteen had to stop for six weeks.",
            "No significant difference in the rate of improvement. The VISA-A-S score went from 57 to 85 at twelve months in those who kept going, and from 57 to 91 in those who rested — both improved markedly.",
            "Do not transpose that result to everything. A tendon and a bone do not follow the same rule: for a bone stress injury, George's criteria demand the opposite — no more bony tenderness, pain-free walking — before the first step.",
          ],
        },
        {
          h: "What the studies do not show",
          p: [
            "There is no validated numerical rule. The 10% rule failed in a randomised trial; Nielsen's 30% threshold does not reach significance and comes from an exploratory study; Damsted concludes that the evidence is very limited; George, that it is level IV.",
            "What is documented is not a percentage but a sequence: criteria before running, walk-run intervals, lengthen before you speed up, watch the symptoms. Less satisfying than a number, and it is all the literature allows us to say.",
          ],
        },
        {
          h: "What Pacevo does with a reported pain",
          p: [
            "When you mark an area on the body chart at a level of at least 4 out of 10, the app records it: the current week loses one quality session, and the reason \"pain reported\" appears in your plan.",
            "\"It's better\" is not \"it's resolved\": until you declare the complaint over, it keeps weighing. But a pain not re-reported for fourteen days stops restricting the plan, so that a forgotten report does not lock you in.",
            "As long as it is active, it counts as an alarm signal: it cancels the floor that otherwise keeps one quality session during a race build-up. The plan may drop to zero intensity, even a few weeks out from a race.",
            "The return itself is driven by observation: below four running sessions observed over 28 days, no quality is prescribed; below eight, only one. And because a break collapses chronic load, the acute:chronic ratio climbs for someone perfectly fresh: HRV clearly above baseline, a decent night and no pain are enough for that rise not to be penalised.",
          ],
        },
      ],
    },
    "quelle-application-coaching-running-2027-six-questions": {
      chapo:
        "A comparison written by the publisher of one of the apps being compared isn't worth much. Here instead are six questions to put to any of them, ours included, with what the literature says when it says something. Our own answers come at the end, limits included.",
      avertissement:
        "This article discusses pain and health data without giving medical advice. A training app is not a clinician: pain that persists should be shown to a doctor or a physiotherapist.",
      blocs: [
        {
          h: "1. Does the plan change when your week changes?",
          p: [
            "A plan fixed over twelve weeks assumes you will do every session, in order, well rested. A real week contains a missed session, a short night, a trip.",
            "The question to ask is simple: what happens to the rest of the plan after a skipped session? If the answer is “nothing”, you have a document, not a coach.",
            "It can be checked during the trial period: skip a session and watch what moves.",
          ],
        },
        {
          h: "2. Does the session reach your watch?",
          p: [
            "“Compatible with your watch” covers two very different things. Either the app READS your runs after the fact. Or it SENDS the day's session to your wrist, with its steps and targets.",
            "Only the second spares you from memorising an interval session or pulling out your phone between two reps. Ask for the list of brands that receive the session, not the list of brands that are “synced”.",
          ],
        },
        {
          h: "3. What does it judge your intensity on?",
          p: [
            "A Swiss team led by Rahel Gilgen-Ammann tested eight GPS sport watches in three types of area (urban, forest, athletics track), while walking, running and cycling (JMIR mHealth and uHealth, 2020). Across all areas and activities, the mean absolute error on distance ranges from 3.2% to 6.1% depending on the watch, and distances are less accurate in urban and forest areas than on the track.",
            "What follows is our reasoning, not a finding of the study, which measures distances and not paces: the pace shown on your wrist is computed over a few seconds, so from very few positions. An app that grades your session on raw pace can blame you, under tree cover, for a deviation you never made.",
            "So ask whether intensity is also judged on heart rate, which depends on no satellite.",
          ],
        },
        {
          h: "4. What does it do when the data is missing?",
          p: [
            "Without a test or a history, no software knows your maximal aerobic speed or your maximum heart rate. The temptation is to display a “default” value anyway, because an empty screen is less reassuring than a number.",
            "An invented value produces wrong paces and zones, presented with the same confidence as a measurement. The right answer is less flattering: say the data is missing, and offer a test.",
          ],
        },
        {
          h: "5. Which progression rule does it apply, and what does it do with pain?",
          p: [
            "The most quoted rule, not increasing your volume by more than 10% a week, has been put to the test in at least one randomised trial. Buist and colleagues (2008) allocated 532 novice runners, who were preparing for a 6.7 km event, to either a 13-week graded programme built on that rule or a standard 8-week programme. Running-related injuries: 20.8% in the first group, 20.3% in the second (P = 0.90).",
            "In these novices, the programme built on the 10% rule therefore did not reduce injuries compared with the standard programme. An app that presents this rule as protection claims more than this trial found. Ask instead how it avoids abrupt jumps in load.",
            "And ask what it does with pain you report. It can lighten the week and point you to a health professional. It must not make a diagnosis.",
          ],
        },
        {
          h: "6. What happens to your health data?",
          p: [
            "Heart rate, sleep, weight, pain: these are health data, which European law protects more strictly than other data.",
            "Three things are worth reading in the privacy policy before creating an account: where the database is hosted, which processors receive what (AI providers in particular), and how to have your data deleted. A policy that does not name its processors does not answer the question.",
          ],
        },
        {
          h: "Our answers, limits included",
          p: [
            "Pacevo is published by the author of this article: read what follows as the answer of an interested party.",
            "The plan covers a rolling seven days and is recalculated from your actual sessions, by fixed rules and not by a language model. The calendar shows the reasoning behind the plan: target, last session, reasons for any easing.",
            "With Premium and during the trial, the session goes to your watch: Garmin, COROS, Suunto, Wahoo, Amazfit or Huawei. Apple Watch receives it through a third-party iPhone app, Intervals Companion. Polar does not receive the session: your runs come into Pacevo, and you follow your session in the app. On intensity, our answer is limited: Pacevo re-reads, through intervals.icu, the GPS traces recorded by your watch and corrects none of their errors.",
            "No default maximal aerobic speed or maximum heart rate is displayed as a measurement: when the data is missing, the app says so.",
            "A painful area reported at 4 out of 10 or more removes one quality session from the current week's budget. The app makes no diagnosis.",
            "The database is hosted in the European Union, in Frankfurt. AI-written analyses send training data to Google (Gemini); the full list of processors is on our privacy page.",
            "Now our limits. Garmin and Polar can connect directly to Pacevo; for other watches, you need an intervals.icu account. With Garmin or Polar connected directly, the workouts you did before connecting do not come in, and the later ones arrive without their GPS trace. Connecting Garmin directly also permanently stops the texts written by AI. If you care about your traces or those texts, go through intervals.icu, with Garmin as well as with Polar. Hammerhead bike computers also connect directly, for your rides only: those from the last 30 days come in too, but without a GPS trace either. The strength session is not sent to your wrist. And Pacevo publishes no outcome figures, neither success rates nor minutes gained: it has none measured yet.",
          ],
        },
        {
          h: "What this article does not do",
          p: [
            "It does not rank the apps on the market. A ranking kept by one of the ranked is worth nothing, and their features change faster than an article.",
            "The six questions, though, do not go out of date: put them to each app, during its trial period, before paying.",
          ],
        },
      ],
    },
    "sommeil-et-performance-du-coureur": {
      chapo:
        "It is the one session of the week nobody writes on their calendar, and the literature puts a fairly firm number on what losing it costs. It is far thinner than you would think on what you actually care about: sleeping more, and what your watch knows about it.",
      avertissement:
        "This article is about training, not medicine. Sleepiness that persists despite long nights, snoring with breathing pauses, settled insomnia or fatigue that rest does not relieve are reasons to see a doctor: they are a physician's business, not a dashboard's or a blog article's.",
      blocs: [
        {
          h: "What a lost night costs, and why long efforts pay the most",
          p: [
            "The meta-analysis by Lopes and colleagues (2023) pools 31 studies and 478 participants, and produces 38 effect sizes on endurance alone. Its verdict: a moderate negative effect, a standardised mean difference of -0.52 (95% CI: -0.67 to -0.38). Clear, but not the collapse one imagines.",
            "A single factor comes out significant: exercise lasting more than 30 minutes is more degraded than shorter efforts (p = 0.035). Training status changes nothing, and one sleepless night or several shortened ones count the same.",
            "The review by Fullagar and colleagues (2015) qualifies this: some maximal efforts and gross motor performances can be MAINTAINED despite sleep loss, while cognitive performance becomes slower and less accurate. It calls these findings equivocal, in fact. The only numerical marker left is Lopes': the longer the effort, the more it is degraded.",
          ],
        },
        {
          h: "What the literature does NOT settle — and it is your case",
          p: [
            "The scenario studied is not yours. The expert consensus by Walsh and colleagues (2020), in the British Journal of Sports Medicine, holds that performance is reduced by a night or more WITHOUT sleep, but that the influence of PARTIAL restriction over one to three nights — \"a more real-world scenario\" — remains unclear.",
            "Lopes adds that the effect in well-trained and professional athletes is unknown, and recalls the quality of what is being pooled: risk of bias is low in only 8% of the studies, unclear in 74%, high in 18%. Walsh draws up the same list for this literature: inadequate experimental control, a lack of females, questions about the validity of the assessment tools.",
          ],
        },
        {
          h: "Sleeping more: the most-touted lead, the least supported",
          p: [
            "The systematic review by Silva and colleagues (2021) looked for what is known about sleep extension: of 74 articles, 5 were eligible, TWO were included.",
            "They extended time in bed or total sleep time by 26 to 106 minutes. Across fifteen measures, six show a large effect size; the rest range from trivial to medium. The quality of evidence ranges from very low to moderate across ten outcomes.",
            "The authors conclude that extension MAY be beneficial and themselves call that conclusion tentative; Walsh lists it among the topics to research.",
          ],
        },
        {
          h: "Napping: the frankest figure, and its caveats",
          p: [
            "The meta-analysis by Zheng and colleagues (2026) pools 12 randomised trials and 179 athletes, and measures the effect of a nap between 13:00 and 15:30, following a presumed normal night.",
            "The effect on endurance is large: 0.96 (95% CI: 0.62 to 1.29; p < 0.001). Agility improves moderately, 0.55 (0.01 to 1.09; p = 0.048). Power and strength give 0.50, with an interval crossing zero (-0.09 to 1.09): effect not demonstrated. Beyond 60 minutes of napping, endurance goes from 0.96 to 1.38.",
            "The caveat is in the title: these athletes play team ball sports. Transferring this to a runner is plausible, not measured.",
          ],
        },
        {
          h: "What your watch knows about your nights, and what it misses",
          p: [
            "The study by Chinoy and colleagues (2021) compared seven consumer devices with polysomnography, the laboratory reference: 34 healthy young adults (22 women), three consecutive nights including one deliberately disrupted.",
            "At detecting that you are asleep, they are excellent: epoch-by-epoch sensitivity is at least 0.93 for all of them. At detecting that you are AWAKE, specificity falls to between 0.18 and 0.54 — a watch readily counts as sleep moments when you are not sleeping.",
            "The Garmin devices tested performed worse than standard actigraphy, where most of the others did as well or better; assessment of sleep STAGES is judged inconsistent; and the devices tend to perform worse on disrupted nights, the ones you care about. What the study validates is the detection of sleep, not the breakdown by stage. Our reading, not the study's: a displayed duration is worth an order of magnitude and a trend, and, given the specificity, rather overestimated.",
          ],
        },
        {
          h: "There is no eight-hour norm",
          p: [
            "Walsh and colleagues are explicit: a one-size-fits-all recommendation — 7 to 9 hours a night — is unlikely to be ideal for health and performance. They advocate an individualised approach taking the athlete's PERCEIVED sleep needs into account.",
            "They do set a health marker: in the wider population, habitually sleeping less than 7 hours a night increases susceptibility to respiratory infection. Fullagar, for his part, suggests that a reduction in sleep quality and quantity COULD result in an autonomic nervous system imbalance simulating the symptoms of overtraining syndrome. Walsh finally sorts the risk factors into two families: sport-specific ones (training, travel, competition) and non-sport ones — female gender, stress, anxiety.",
          ],
        },
        {
          h: "What Pacevo does with your nights",
          p: [
            "The app reads what your watch sends through intervals.icu — duration, the night's score, respiration rate — and draws two signals from it, not one.",
            "The first is last night: a score below 60 out of 100, OR less than 6 hours of sleep, counts as a \"degraded night\" — provided the measurement is at most two days old. The second is debt, over the three preceding nights: each one is compared with YOUR habitual duration — the median of your measured nights, if you have at least seven — and the signal only lights up at 2 h 30 of cumulative shortfall. No eight-hour norm hard-coded: someone living on 6 h 30 would otherwise be in debt every day, and a signal that is always on signals nothing.",
            "In the plan, a degraded night takes one notch off the week's budget of hard sessions, with the reason written out in plain words. A single signal leaves the session in place; two have it lightened — about a third less of the main set, or an easy run. On the sleep side, two combinations turn the light red, with no intensity that day: a degraded night AND falling heart rate variability, or an acute drop in variability confirmed by the night or the debt.",
            "Two silences are deliberate. Watch not worn: the data is absent, not bad, nothing lights up. And the stages are not served back to you: the intervals.icu API does not provide them, and the column is written empty rather than zero, so as not to manufacture a \"0% deep sleep\". Given what Chinoy measures about stages, little is lost.",
          ],
        },
      ],
    },
  },
  de: {
    "deficit-energetique-relatif-reds-coureur": {
      chapo:
        "Das wichtigste Thema dieses Blogs und das am wenigsten erzählte. Wenn das, was du isst, nicht mehr deckt, was du verbrauchst, bricht nicht zuerst die Leistung weg — sondern Knochen, Hormone und Immunsystem.",
      avertissement:
        "Dieser Artikel beschreibt ein anerkanntes medizinisches Syndrom. Er ist weder ein Diagnosewerkzeug noch ein Ersatz für eine Konsultation. Wenn du dich in mehreren der beschriebenen Zeichen wiedererkennst, sprich mit einer Ärztin oder einem Sporternährungsberater — und wenn das Verhältnis zum Essen belastend ist, mit einer Fachperson für psychische Gesundheit.",
      blocs: [
        {
          h: "Wovon wir sprechen",
          p: [
            "Das Internationale Olympische Komitee veröffentlicht seit 2014 einen Konsens zu dem, was es heute REDs nennt — Relative Energy Deficiency in Sport. Die Fassung von 2023 ist die aktuelle Referenz, und sie ist deutlich: Das Problem ist nicht das Gewicht, sondern die ENERGIEVERFÜGBARKEIT.",
            "Energieverfügbarkeit ist das, was dem Organismus zum Leben bleibt, nachdem das Training bezahlt ist. Ein Läufer kann viel essen und im Defizit sein, wenn er mehr trainiert; ein anderer kann wenig essen und gut zurechtkommen, wenn er wenig läuft. Die Zahl auf der Waage sagt darüber nichts.",
            "Deshalb betrifft das Syndrom auch Männer und Athleten von völlig gewöhnlichem Gewicht. Das Bild des ausgemergelten Läufers ist ein Bild, kein Kriterium.",
          ],
        },
        {
          h: "Was es schädigt, in dieser Reihenfolge",
          p: [
            "Der Körper hört nicht auf einen Schlag auf: Er schaltet Funktionen nach Priorität ab, und die Leistung wird nicht zuerst geopfert. Der IOC-Konsens beschreibt eine Beeinträchtigung mehrerer Systeme.",
            "Zuerst der Knochen, und das ist das Teuerste: Die Knochendichte verschlechtert sich, und Ermüdungsbrüche folgen. Wiederholte Ermüdungsbrüche bei einem ansonsten seriösen Läufer müssen die Frage nach der Zufuhr aufwerfen, nicht nur nach dem Umfang.",
            "Dann die Hormone. Bei Frauen ist die Amenorrhoe — das Ausbleiben der Regel — das sichtbarste Zeichen, und es ist bei einer Sportlerin nie normal. Bei Männern ist der Testosteronabfall stiller, aber nicht weniger real.",
            "Danach Immunsystem, Schlaf, Stimmung, Regenerationsfähigkeit. In diesem Stadium trainiert der Athlet genauso viel und macht immer weniger Fortschritte — und sein üblicher Schluss lautet, er tue nicht genug.",
          ],
        },
        {
          h: "Die Zeichen, die alarmieren sollten",
          p: [
            "Stagnation oder Rückschritt trotz gleichbleibendem Training. Wiederholte Knochenverletzungen. Ungewohntes Frieren. Schlaf, der sich ohne Grund verschlechtert. Nachlassende Libido. Bei Frauen unregelmäßige oder ausbleibende Regelblutungen.",
            "Keines dieser Zeichen beweist für sich genommen etwas — alle haben andere mögliche Ursachen. Es ist ihre HÄUFUNG bei jemandem, der viel trainiert und wenig isst, die zu einer Konsultation führen sollte.",
            "Eine häufige Falle: Herzratenvariabilität und Ruhepuls können lange unauffällig bleiben. Eine Uhr erkennt dieses Syndrom nicht, und das Fehlen einer Warnung auf einem Dashboard ist keine Freigabe.",
          ],
        },
        {
          h: "Der Sonderfall der gewollten Gewichtsabnahme",
          p: [
            "Über das Laufen abnehmen zu wollen ist legitim, und viele tun es ohne Probleme. Das Risiko entsteht nicht aus der Absicht, sondern aus dem TEMPO: Ein zu großes, zu lange gehaltenes Defizit bei gleichzeitig steigender Trainingsbelastung kippt in REDs.",
            "Daraus folgen zwei einfache Regeln. Ein Defizit wird langsam aufgebaut, und nie während eines harten Trainingsblocks oder kurz vor einem Wettkampf. Und es gibt eine Untergrenze, unterhalb derer weiteres Abnehmen der Leistung nichts bringt und die Gesundheit kostet.",
          ],
        },
        {
          h: "Was Pacevo aus diesem Thema macht",
          p: [
            "Der Abnehm-Modus der App ist auf dieser Logik gebaut und nicht auf der reinen Abnahmegeschwindigkeit. Das tägliche Defizit ist gedeckelt, der angestrebte Verlust ist als Prozentsatz des Körpergewichts pro Woche begrenzt, und die Berechnung stoppt an einer Untergrenze — unterhalb eines Body-Mass-Index von 21 wird Erhaltung erzwungen.",
            "Gewichtsverfolgung, Verbrauch und Proteinzufuhr sind vom Defizit selbst getrennt, damit sich jemand wiegen kann, ohne dass dies mechanisch eine Restriktion auslöst.",
            "Nichts davon ersetzt eine Fachperson. Was Software leisten kann, ist sich zu weigern, Unvernünftiges vorzuschlagen — und das ist schon viel, denn der erste Reflex eines frustrierten Läufers ist, mehr zu tun und weniger zu essen.",
          ],
        },
      ],
    },
    "renforcement-courir-plus-vite-sans-courir": {
      chapo:
        "Es ist einer der am besten belegten Zusammenhänge der Ausdauerliteratur — und die Einheit, die fast alle auslassen. Was sie verbessert, was nicht, und wie sie für einen Läufer aussieht.",
      blocs: [
        {
          h: "Was die maßgebliche Übersichtsarbeit sagt",
          p: [
            "Die systematische Übersichtsarbeit von Richard Blagrove, 2018 in Sports Med veröffentlicht, untersuchte die Wirkung von Krafttraining auf die physiologischen Determinanten der Mittel- und Langstreckenleistung. Ihr Schluss ist klar: Krafttraining verbessert die Laufökonomie, ohne die maximale Sauerstoffaufnahme zu verschlechtern.",
            "Laufökonomie ist der Energieaufwand für ein gegebenes Tempo. Zwei Läufer mit derselben VO2max laufen nicht dieselbe Zeit, wenn einer für dieselbe Geschwindigkeit weniger aufwendet. Es ist ein eigenständiger Leistungshebel, und ein zugänglicherer als die VO2max, sobald man einige Trainingsjahre hinter sich hat.",
            "Ein zweiter, weniger sichtbarer Effekt: Krafttraining wirkt auf die Toleranz gegenüber wiederholter Belastung. Wer besser wegsteckt, trainiert regelmäßiger — und Regelmäßigkeit bringt mehr als jede einzelne Einheit.",
          ],
        },
        {
          h: "Was es nicht ist",
          p: [
            "Es ist kein ästhetisches Bodybuilding, und die Angst vor „Masse\" ist unbegründet: Schwere Lasten bei wenigen Wiederholungen entwickeln vor allem die neuronale Ansteuerung.",
            "Es ist auch kein Ersatz für das Laufen. Krafttraining kommt zu einem Laufplan hinzu, es ersetzt ihn nicht — und erst recht nicht den ruhigen Grundlagenlauf.",
            "Schließlich ist es keine Garantie gegen Verletzungen. Belastungsanstieg, Schlaf, Vorgeschichte und Untergrund zählen ebenso. Kraft ist ein Faktor unter mehreren, nur einer der am leichtesten hinzuzufügenden.",
          ],
        },
        {
          h: "Wie es konkret aussieht",
          p: [
            "Ein bis zwei Einheiten pro Woche reichen, und sie sind kurz. Das Wesentliche liegt in wenigen Bewegungen für die hintere Kette und den Bodenkontakt: Kniebeuge, Ausfallschritt, rumänisches Kreuzheben, Step-up und einbeiniges Arbeiten — Laufen ist eine Übung auf jeweils einem Bein.",
            "Zwei Platzierungsregeln ersparen die meisten Probleme. Keine schwere Krafteinheit am Vortag einer Qualitätseinheit. Und lieber NACH einem Lauf im Tagesverlauf als davor, um nicht auf schon leeren Beinen zu laufen.",
            "In Phasen hoher Belastung bleibt die Einheit, wird aber leichter. Sie in den acht härtesten Wochen ganz zu streichen heißt, die Anpassung genau dann zu verlieren, wenn sie am meisten schützt.",
          ],
        },
        {
          h: "Der Trail-Fall",
          p: [
            "Bergab bremst der Muskel, während er sich verlängert — eine besonders belastende Kontraktionsform, und sie erzeugt die hölzernen Oberschenkel am nächsten Tag.",
            "Hier wird Krafttraining spezifisch: exzentrische Arbeit, und vor allem Abfahrten im Training. Kein Studio ersetzt die Erfahrung, mehrfach das hinuntergelaufen zu sein, was der Wettkampf verlangen wird.",
          ],
        },
        {
          h: "Wo es in der App steckt",
          p: [
            "Pacevo integriert Krafttraining ins Programm, statt es danebenzustellen: Der Kraft-Leitfaden ist aus dem Trainingsbereich erreichbar, und der Kontext des Coaches sieht beim Planaufbau ein bis zwei Einheiten pro Woche vor.",
            "Die Krafteinheit wird nicht auf die Uhr geschoben — die Uhr erhält Laufeinheiten. Das ist eine Grenze der Synchronisationskette, kein Versehen.",
          ],
        },
      ],
    },
    "cycle-menstruel-et-entrainement-ce-que-dit-la-meta-analyse": {
      chapo:
        "Viele Apps verkaufen eine Periodisierung nach dem Zyklus. Die maßgebliche Meta-Analyse ist deutlich vorsichtiger als dieses Versprechen — und diese Vorsicht ist selbst die nützlichste Information.",
      avertissement:
        "Dieser Artikel fasst allgemeine wissenschaftliche Literatur zusammen. Ausbleibende, sehr schmerzhafte oder sehr starke Regelblutungen sind keine Trainings-, sondern eine medizinische Frage.",
      blocs: [
        {
          h: "Was die Meta-Analyse fand",
          p: [
            "Kelly McNulty und Kolleginnen veröffentlichten 2020 in Sports Med eine systematische Übersicht mit Meta-Analyse zur Wirkung der Zyklusphase auf die Leistungsfähigkeit bei eumenorrhoischen Frauen — also mit regelmäßigem Zyklus und ohne hormonelle Verhütung.",
            "Ihr Schluss hat zwei Teile, und der zweite wiegt so schwer wie der erste. Es gibt einen Effekt der Zyklusphase auf die Leistung, aber er ist von GERINGEM Ausmaß. Und die Qualität der verfügbaren Studien ist insgesamt niedrig, was Vorsicht bei der Auslegung verlangt.",
            "Vor allem ist die Variabilität zwischen Personen beträchtlich. Was der Zyklus bei einer Athletin bewirkt, sagt nichts darüber, was er bei einer anderen bewirkt — und deshalb liegt eine allgemeine Regel wie „in der Follikelphase drücken, in der Lutealphase zurücknehmen\" oft daneben.",
          ],
        },
        {
          h: "Warum starre Periodisierung daran vorbeigeht",
          p: [
            "Eine kalendergestützte Periodisierung unterstellt zweierlei: dass dein Zyklus regelmäßig ist und dass deine Reaktion dem Durchschnitt ähnelt. Beide Annahmen sind fragil, und die zweite wird durch die beobachtete Variabilität widerlegt.",
            "Sie hat auch einen Preis: grundsätzlich auf eine Qualitätseinheit für einen Teil jedes Monats zu verzichten, entzieht dem Jahr einen erheblichen Anteil intensiver Arbeit. Auf Basis eines Effekts, den die Literatur als gering bezeichnet, ist das ein schlechter Tausch.",
            "Hinzu kommt, dass viele Frauen hormonell verhüten, was das Bild verändert — die zitierte Meta-Analyse betrifft ausdrücklich Frauen ohne hormonelle Verhütung, und eine eigene Übersichtsarbeit hat sich mit oralen Kontrazeptiva befasst.",
          ],
        },
        {
          h: "Was besser funktioniert: beobachten statt unterstellen",
          p: [
            "Der vertretbare Ansatz ist individuell. Notiere Zyklus für Zyklus, wo die schlechten Einheiten fallen, das Gefühl schwerer Beine, Schlaf und Appetit. Nach einigen Monaten zeigt sich ein Muster — oder eben nicht, und auch das ist eine Antwort.",
            "Zeigt es sich, richtet sich die Anpassung nach DEINEM Muster, nicht nach einem Bevölkerungsmittel. Und sie betrifft oft weniger das Streichen einer Einheit als ihr Verschieben um achtundvierzig Stunden.",
            "Zwei praktische Punkte stehen außerhalb der Leistungsdebatte und verdienen eigene Behandlung: Eisen, dessen Bedarf durch Menstruationsverluste steigt, und schmerzhafte Symptome, die eine medizinische Frage sind und kein Trainingsplan.",
          ],
        },
        {
          h: "Die Verbindung zu REDs",
          p: [
            "Ein Punkt ist keine Nuance, sondern ein Alarm: Ausbleibende Regelblutungen sind bei einer Sportlerin nie normal. Es ist eines der sichtbarsten Zeichen des relativen Energiedefizits, das der IOC-Konsens beschreibt.",
            "Die Abkürzung „ich trainiere viel, daher kommt das\" ist verbreitet und falsch. Ein Zyklus, der verschwindet, gehört zu einer Ärztin, nicht in die Rubrik Trainingsanpassung.",
          ],
        },
        {
          h: "Was Pacevo anbietet und was es nicht tut",
          p: [
            "Die App erlaubt, eine Zyklusverfolgung zu aktivieren: Die Phase geht dann in den Kontext des Coaches ein wie Schlaf, Herzratenvariabilität oder Belastung, und wirkt auf die Verteilung der Intensität.",
            "Sie ist standardmäßig aus, und das ist Absicht. Es sind intime Gesundheitsdaten, und nichts rechtfertigt, sie bei jemandem zu erheben, der nicht ausdrücklich darum gebeten hat.",
            "Was die App nicht tut: für dich entscheiden, dass eine Phase schlecht ist. Sie kreuzt die Information mit dem Rest, und der Kalender erklärt seine Entscheidung — was dir die Möglichkeit lässt, ihr zu widersprechen, und genau das ist der Zweck.",
          ],
        },
      ],
    },
    "ravitaillement-marathon-quoi-quand-combien": {
      chapo:
        "Zur Kohlenhydratzufuhr während der Belastung gibt es in der Literatur einen recht stabilen Konsens. Hier steht, was er sagt, woher die Zahlen stammen — und warum der wichtigste Punkt nicht die Menge ist, sondern das Training deines Darms.",
      avertissement:
        "Dieser Artikel fasst allgemeine Empfehlungen aus wissenschaftlichen Publikationen zusammen. Er ersetzt nicht den Rat einer Ärztin oder eines Ernährungsberaters, insbesondere bei Verdauungsbeschwerden, Diabetes, Schwangerschaft oder laufender Behandlung.",
      blocs: [
        {
          h: "Warum es das Thema gibt",
          p: [
            "Der Körper speichert eine begrenzte Menge Glykogen — in Leber und Muskulatur. Bei langer Ausdauerbelastung wird diese Reserve zum limitierenden Faktor, lange vor den Muskeln selbst. Das ist die physiologische Ursache dessen, was Läufer den Mann mit dem Hammer nennen.",
            "Kohlenhydrate während der Belastung zuzuführen dient nicht dazu, vage „Energie zu haben\": Es dient dazu, eine Reserve zu schonen, die man am Wettkampftag nicht vergrößern kann.",
          ],
        },
        {
          h: "Wie viel: was der Konsens sagt",
          p: [
            "Asker Jeukendrups 2014 in Sports Med veröffentlichte Übersicht schlägt eine Skala nach Belastungsdauer vor statt einer einzigen Zahl. Etwa 30 bis 60 Gramm Kohlenhydrate pro Stunde bei ein bis zweieinhalb Stunden; bis zu rund 90 Gramm pro Stunde darüber hinaus, aber unter einer genauen Bedingung, die gleich folgt.",
            "Das gemeinsame Positionspapier des American College of Sports Medicine zu Ernährung und Leistung aus dem Jahr 2016 weist in dieselbe Richtung und ordnet diese Mengen in die Gesamternährung ein.",
            "Diese Spannen sind bewusst weit. Gewicht, Tempo, Hitze und individuelle Verträglichkeit verschieben den Regler, und der Abstand zwischen zwei gleich starken Läufern ist beträchtlich.",
          ],
        },
        {
          h: "Die Bedingung, die alle vergessen: zwei Zucker, nicht einer",
          p: [
            "Glukose passiert die Darmwand über einen Transporter, der sättigt — das deckelt die Aufnahme bei etwa 60 Gramm pro Stunde. Fruktose nutzt einen anderen Transporter, der nicht gleichzeitig sättigt.",
            "Deshalb beruhen hohe Zufuhren auf einer Mischung aus Glukose und Fruktose. 90 Gramm pro Stunde mit reiner Glukose gehen nicht durch: Der Überschuss bleibt im Darm, und genau dort entstehen die Verdauungsprobleme, die ein Rennende ruinieren.",
            "Konkret heißt das: Etikett lesen. Ein Produkt mit ausgewiesenem Verhältnis von zwei zu eins zwischen Glukose und Fruktose ist dafür gemacht, ein anderes nicht.",
          ],
        },
        {
          h: "Wann: das Rennen beginnt vor dem Start",
          p: [
            "In den Tagen davor geht es darum, mit vollen Speichern anzutreten — also kohlenhydratreiche Ernährung und reduziertes Trainingsvolumen. Das Tapering zählt hier so viel wie der Teller.",
            "Am Morgen eine verträgliche Mahlzeit einige Stunden vor dem Start, aus dem, was du schon getestet hast. Das ist nicht der Tag für ein neues Brot.",
            "Während des Rennens ist die nützlichste Regel: früh anfangen und aufteilen. Zu warten, bis man Hunger hat, ist bereits zu spät — die Magenentleerung braucht Zeit, und das Aufholen in einer großen Portion ist genau das, was der Darm verweigert.",
          ],
        },
        {
          h: "Trinken: nach Durst, und an Natrium denken",
          p: [
            "Die Empfehlung, den Organismus zu fluten, ist aufgegeben. Nach Durst zu trinken bleibt für die meisten der sicherste Anhaltspunkt, und viel zu viel reines Wasser bei langer Belastung birgt eine echte Gefahr — die Hyponatriämie, eine Verdünnung des Blutnatriums.",
            "Bei Hitze oder starkem Schwitzen zählt die Natriumzufuhr so viel wie die Trinkmenge. Die meisten Sportgetränke enthalten welches; reines Wasser nicht.",
          ],
        },
        {
          h: "Der wichtigste Punkt: den Darm trainieren",
          p: [
            "Der Darm passt sich an das an, was regelmäßig von ihm verlangt wird. Wer im Training nie isst und am Wettkampftag 90 Gramm pro Stunde aufnimmt, mutet seinem Magen im schlechtesten Moment eine unbekannte Last zu.",
            "Die praktische Folge ist einfach und wird am wenigsten befolgt: Die langen Läufe sind der Ort, an dem die Verpflegung getestet wird. Gleiche Produkte, gleiche Mengen, gleiche Abstände wie am Wettkampftag. Der Ernährungsplan wird im Training geprobt, genau wie das Tempo.",
          ],
        },
        {
          h: "Danach",
          p: [
            "Die Wiederauffüllung des Glykogens ist in den Stunden nach der Belastung schneller, was zählt, wenn Wettkämpfe aufeinanderfolgen — deutlich weniger, wenn der nächste in drei Wochen ist.",
            "Bei einem Zielwettkampf ist die eigentliche Frage danach nicht das Stoffwechselfenster, sondern die Belastung sinken zu lassen, bevor man wieder loslegt.",
          ],
        },
      ],
    },
    "chaussure-de-trail-ce-qui-compte-avant-la-marque": {
      chapo:
        "Dieser Artikel versprach einmal einen „Vergleich nach deinem Laufstil\": Dafür hätte man konkrete Modelle bewerten müssen, nach Kriterien, die wir nicht messen — und die Rangliste wäre mit der nächsten Kollektion veraltet. Hier stehen stattdessen die vier Parameter, die wirklich entscheiden, und was die Literatur zu jedem sagt.",
      blocs: [
        {
          h: "Das Gewicht, der einzige Parameter mit klar belegtem Zusammenhang",
          p: [
            "Hier ist die Datenlage am deutlichsten. Arbeiten von Wouter Hoogkamer und Kollegen zeigten, dass eine Veränderung der Laufökonomie sich direkt in der Leistung über die Distanz niederschlägt — und die Masse am Fuß ist einer der einfachsten Hebel dieser Ökonomie.",
            "In der Praxis: Ein schwererer Schuh schützt mehr, kostet aber bei jedem Schritt, und der Preis wird umso länger bezahlt, je länger das Rennen ist. Eine Abwägung, keine Regel — auf grobem Gelände kann Schutz sein Gewicht wert sein.",
          ],
        },
        {
          h: "Die Sprengung: viel Gerede, wenig Belege",
          p: [
            "Die Sprengung ist der Höhenunterschied zwischen Ferse und Vorfuß. Sie ist das verbreitetste Marketingargument und eines der schwächsten.",
            "Laurent Malisoux' im American Journal of Sports Medicine veröffentlichte Studie verglich Schuhe unterschiedlicher Sprengung bei Freizeitläufern: Ein Effekt der Sprengung auf das Verletzungsrisiko ließ sich in der Gesamtgruppe nicht nachweisen. Anders gesagt: Es gibt keine „richtige\" Sprengung, die für alle gilt.",
            "Die praktische Folge befreit: Nimm die Sprengung, an die du gewöhnt bist, und wenn du wechseln willst, tu es schrittweise — der abrupte Wechsel ist das Problem, nicht der Wert selbst.",
          ],
        },
        {
          h: "Die Stollen: das Gelände entscheidet",
          p: [
            "Tiefe, weit stehende Stollen greifen in Schlamm und geben Erde frei; auf trockenem Fels sind sie unbequem und verschleißen schnell. Flache Stollen greifen auf Stein und rollen auf laufbaren Passagen gut; sobald es rutschig wird, verlieren sie.",
            "Es gibt also keine beste Sohle, nur eine beste Sohle für DEIN übliches Gelände. Wer auf lehmigem Waldboden läuft und wer auf trockenem Kalk läuft, haben nicht denselben Bedarf, und kein generischer Test entscheidet das für sie.",
          ],
        },
        {
          h: "Dämpfung und Schutz: eine Frage der Dauer",
          p: [
            "Je länger die Belastung, desto mehr summieren sich die Stöße und desto mehr zählt die Dämpfung. Bei kurzem, schnellem Format gibt ein flacher, präziser Schuh besseres Bodengefühl.",
            "Die Steinschutzplatte beurteilt man nicht nach Komfort, sondern nach Steinen: Auf steinigem Gelände wird ihr Fehlen spät im Rennen bezahlt, wenn die Fußsohle nichts mehr verzeiht.",
          ],
        },
        {
          h: "Was mehr zählt als alles andere: die Passform",
          p: [
            "Der auf dem Papier beste Schuh nützt nichts, wenn er nicht zu deinem Fuß passt. Vorfußbreite, Fersenhalt und Volumen schwanken zwischen Marken enorm — oft stärker als die technischen Parameter, über die alle reden.",
            "Der Fuß schwillt bei langer Belastung an: am Abend anprobieren, mit den Wettkampfsocken, und vorne Platz lassen. Ein im Laden perfekt sitzender Schuh ist im 40. Kilometer zu klein.",
          ],
        },
        {
          h: "Die ehrliche Schlussfolgerung",
          p: [
            "Keine Rangliste kann dir sagen, welches Modell du nehmen sollst, weil die beiden entscheidenden Parameter — dein Gelände und dein Fuß — in keinem Test vorkommen.",
            "Was sich hingegen tun lässt, ist den Verschleiß zu verfolgen. Pacevo erfasst die Kilometer pro Paar: Das ist eine gemessene Tatsache, keine Meinung, und sie schlägt jedes Bauchgefühl bei der Frage, wann ein Paar am Ende ist.",
          ],
        },
      ],
    },
    "choisir-son-premier-ultra-ce-qui-distingue-les-epreuves": {
      chapo:
        "Dieser Artikel hieß einmal „die französischen Trails, die du 2026 nicht verpassen darfst\": eine datierte Liste, die in sechs Monaten falsch wäre. Hier stehen stattdessen die Kriterien, die entscheiden, ob ein Rennen zu dir passt — und die veralten nicht.",
      blocs: [
        {
          h: "Die Distanz ist das schlechteste Kriterium",
          p: [
            "Zwei 80-km-Rennen haben fast nichts gemeinsam, wenn eines 1 500 Höhenmeter hat und das andere 5 000. Der Anstieg entscheidet über die Zeit auf den Beinen, den Anteil des Gehens, die Belastung der Abfahrten — und es ist die Abfahrt, nicht der Aufstieg, die die Oberschenkel zerstört.",
            "Ein nützlicherer Anhaltspunkt als die Distanz allein ist das Verhältnis von Höhenmetern zu Kilometern. Ab einer gewissen mittleren Steigung läuft man nicht mehr wirklich: Man wandert schnell bergauf und steckt bergab ein. Weder besser noch schlechter, aber es verlangt einen anderen Aufbau.",
            "Zweiter Anhaltspunkt: das vom Veranstalter gesetzte Zeitlimit. Es sagt weit besser als die Kilometerzahl, an welche Zielgruppe sich das Rennen richtet.",
          ],
        },
        {
          h: "Cut-offs, die Einschränkung, die man zu spät entdeckt",
          p: [
            "Die meisten Ultras schreiben Durchgangszeiten an Zwischenpunkten vor. An einer Verpflegung gestoppt zu werden, weil man zehn Minuten zu spät ist, ist das häufigste Scheitern — und das vermeidbarste.",
            "Sie werden vor der Anmeldung gelesen, nicht am Vorabend. Vergleiche sie mit deinem echten Tempo im Gebirge, nicht mit dem auf der Straße: Der Unterschied ist erheblich, und genau daran zerschellen optimistische Hochrechnungen.",
          ],
        },
        {
          h: "Die Nacht ändert alles",
          p: [
            "Sobald ein Rennen in die Nacht reicht, wird es eine andere Übung: verminderte Wachsamkeit, schlechter lesbares Gelände, Kälte, und ein Schlafmanagement, das es in kurzen Formaten nicht gibt.",
            "Ein erster Ultra, der vor Einbruch der Dunkelheit endet, ist eine vernünftigere Steigerung als ein Nachtformat gleicher Distanz. Ist die Nacht unvermeidbar, wird sie geprobt — mindestens ein langer Lauf mit Stirnlampe.",
          ],
        },
        {
          h: "Autonomie und Verpflegung",
          p: [
            "Manche Rennen verpflegen oft und reichlich, andere verlangen lange Autonomie, mitunter beim Wasser. Die Pflichtausrüstung folgt daraus, und sie wiegt.",
            "Diese Angaben stehen im Reglement. Sie zu lesen heißt auch, vorwegzunehmen, was du tragen wirst — und was du folglich im langen Lauf getestet haben musst.",
          ],
        },
        {
          h: "Die Qualifikationssysteme",
          p: [
            "Mehrere große Rennen nehmen keine direkte Anmeldung an. Der UTMB-Zirkel etwa nutzt einen aus Ergebnissen berechneten Leistungsindex und auf gelabelten Rennen zu erwerbende Qualifikationssteine, um in die Auslosung bestimmter Events zu kommen.",
            "Das sind offizielle Verfahren, deren Modalitäten sich von Jahr zu Jahr ändern. Maßgeblich ist allein die Seite des Veranstalters: Sie vor dem Saisonplan zu lesen erspart die Entdeckung im Januar, dass man im Vorjahr hätte anfangen müssen.",
          ],
        },
        {
          h: "Wie man das konkret nutzt",
          p: [
            "Der Kalender von Pacevo listet kommende Rennen mit Distanz, Datum und Anmeldelink. Ein Rennen als Ziel zu wählen richtet den Aufbau auf sein Datum aus.",
            "Aber die App liest die Reglements nicht für dich. Höhenmeter, Cut-offs, Autonomie und Qualifikation prüft man auf der Seite des Veranstalters — er verpflichtet sich, nicht wir.",
          ],
        },
      ],
    },
    "coach-vocal-en-course-ce-que-ca-change": {
      chapo:
        "Das eigentliche Problem im Rennen ist nicht die Geschwindigkeit, sondern die Tempoeinteilung. Was eine Stimme im Ohr ändert, was sie nicht wissen kann, und warum sie vor allem hilft, wenn du müde bist.",
      blocs: [
        {
          h: "Das Problem, das es adressiert",
          p: [
            "Chester Abbiss und Paul Laursen haben die im Wettkampf gewählten Tempostrategien beschrieben und wie sie auf das Ergebnis wirken. Die durchgehende Schlussfolgerung dieser Literatur: Die Verteilung der Anstrengung zählt, und zu schnell zu starten ist der teuerste Fehler.",
            "Das Problem ist, dass ein Läufer sein Tempo schlecht wahrnimmt — und immer schlechter, je müder er wird. Das Anstrengungsempfinden steigt, während die Geschwindigkeit fällt: Genau in dem Moment, in dem du langsamer wirst, fühlt es sich an, als würdest du beschleunigen.",
          ],
        },
        {
          h: "Was ein Display nicht löst",
          p: [
            "Eine Uhr zeigt das Tempo bereits an. Aber es zu lesen heißt: den Blick senken, scharfstellen und vor allem diese Zahl mit einem Ziel vergleichen, das man im Kopf behält — drei Vorgänge, die im 30. Kilometer teuer werden.",
            "Schlimmer noch: Das Momentantempo schwankt stark, besonders in der Stadt oder unter Baumkronen, wo das Satellitensignal leidet. Wer bei jeder Schwankung korrigiert, läuft ein Ziehharmonika-Rennen — anstrengender als ein gleichmäßiges Tempo.",
          ],
        },
        {
          h: "Was der Ghost Runner ansagt",
          p: [
            "Beim Start erinnert dich eine Stimme an deine Zielzeit und das Tempo, das du halten sollst. Danach sagt sie dir bei jedem Kilometer, ob du auf Kurs bist, Vorsprung oder Rückstand hast, und um wie viele Sekunden.",
            "Dieser Abstand hilft dir zu entscheiden. „5:12\" verlangt noch eine Rechnung; „zwanzig Sekunden Rückstand\" versteht man sofort, auch müde. Die geschätzte Endzeit steht auf dem Handydisplay: Die Stimme sagt sie nicht an.",
            "Und weil es Audio ist, verlangt es weder den Blick zur Seite noch einen Bruch im Laufrhythmus.",
          ],
        },
        {
          h: "Seine Grenzen, und sie sind real",
          p: [
            "Er kennt das Gelände nicht. Ein Anstieg verlangsamt zu Recht; die Ansage einer Abweichung ist dort kein Signal zu beschleunigen, es sei denn, man will die Beine am Berg verbrennen.",
            "Er kennt auch deine Beine nicht. Er vergleicht eine Geschwindigkeit mit einem Ziel; dass dein Oberschenkel seit zehn Minuten zieht, weiß er nicht. Das beim Start gesetzte Ziel kann mitten im Rennen das falsche werden, und das zu entscheiden ist deine Sache.",
            "Schließlich setzt Laufen mit Kopfhörer voraus, die Umgebung noch zu hören. Auf offener Straße nur ein Ohr — und bei manchen Rennen sind Kopfhörer laut Reglement verboten.",
          ],
        },
        {
          h: "Wann es am meisten hilft",
          p: [
            "Bei langen Belastungen im Zieltempo, wo das Abdriften langsam und daher von innen unsichtbar ist. Beim ersten Versuch über eine bestimmte Zeit, wenn das Gefühl noch nicht geeicht ist. Und im Training, um zu lernen, wie sich das Zieltempo wirklich anfühlt.",
            "Bei kurzen Intervallen dagegen bringt er nichts: Die Belastungen sind zu kurz, als dass eine Ansage pro Kilometer überhaupt stattfände.",
          ],
        },
      ],
    },
    "semi-en-moins-de-1h45-construire-le-plan": {
      chapo:
        "1:45 im Halbmarathon heißt, 4:59 pro Kilometer über 21,1 km zu halten. Hier steht, woher jede Einheit eines solchen Aufbaus kommt — und warum der Großteil der Arbeit deutlich langsamer stattfindet.",
      blocs: [
        {
          h: "Was die Zeit rechnerisch verlangt",
          p: [
            "105 Minuten für 21,0975 km ergeben 4:59 pro Kilometer, also etwas mehr als 12 km/h. Das ist keine Meinung, sondern eine Division — und die einzige Zahl dieses Artikels, die eine Leistung beschreibt.",
            "Die Schwierigkeit liegt nicht darin, dieses Tempo zu erreichen: Viele halten es über 5 km. Sie liegt darin, es eine Stunde fünfundvierzig zu halten, und das ist weit mehr ein Ausdauer- als ein Tempoproblem.",
          ],
        },
        {
          h: "Warum der Großteil des Volumens langsam gelaufen wird",
          p: [
            "Das ist der widersinnigste Teil des Aufbaus und der am häufigsten übersprungene. Stephen Seiler hat beschrieben, was Ausdauerathleten auf hohem Niveau tatsächlich tun: Der weit überwiegende Teil ihres Volumens liegt bei niedriger Intensität, nur ein kleiner Anteil bei hoher. Man nennt es polarisierte Verteilung.",
            "Die Intuition sagt das Gegenteil: Wenn ich schnell laufen will, laufe ich schnell. Das Problem ist, dass Intensität Erholung kostet. Wer jede Einheit mittelhart läuft, ist dauerhaft mittelmüde und erholt sich nie genug für eine echte Qualitätseinheit.",
            "In der Praxis muss der Grundlagenlauf wirklich locker sein: ein Tempo, bei dem du in ganzen Sätzen sprechen kannst. Wenn du zum Atmen abbrechen musst, bist du zu schnell.",
          ],
        },
        {
          h: "Die Schwellen-Einheit, das Herzstück",
          p: [
            "Die Schwelle ist etwa das Tempo, das man im Wettkampf rund eine Stunde halten kann. Für einen Halbmarathon in 1:45 liegt es logischerweise etwas über dem Renntempo selbst.",
            "Man trainiert sie in Blöcken — lange Intervalle von mehreren Minuten mit kurzen Pausen — statt am Stück, was erlaubt, Zeit bei dieser Intensität zu sammeln, ohne dass die Einheit unbeherrschbar wird.",
            "Auch höhere Intensität hat ihren Platz. Jan Helgeruds Vergleich von Trainingsformaten zeigte, dass hochintensive Intervalle die maximale Sauerstoffaufnahme stärker verbessern als moderates Dauertraining. Aber das ist Gewürz, nicht Hauptgericht.",
          ],
        },
        {
          h: "Der lange Lauf",
          p: [
            "Er baut auf, was schnelle Einheiten nicht aufbauen: die Fähigkeit durchzuhalten. Er wird locker gelaufen, und seine Dauer zählt mehr als seine Distanz — die Zeit auf den Beinen erzeugt die Anpassung.",
            "Eine nützliche Variante gegen Ende: einen Teil im Zieltempo beenden. Das lehrt, dieses Tempo auf müden Beinen zu finden — genau die Situation im 15. Kilometer.",
          ],
        },
        {
          h: "Das Tapering",
          p: [
            "Die letzten Wochen senken das Volumen und behalten Spitzen an Intensität. Ziel ist positive Frische: Die jüngste Belastung sinkt, die Grundform bleibt.",
            "Der klassische Fehler ist Aufholen zu wollen. Eine harte Einheit zehn Tage vor dem Start holt nichts auf — sie zerstört nur die Frische, die man gerade aufgebaut hat.",
          ],
        },
        {
          h: "Was den Plan unterwegs bewegt",
          p: [
            "Ein acht Wochen im Voraus geschriebener Plan unterstellt, dass diese acht Wochen wie geplant verlaufen. Das tun sie nie: eine harte Arbeitswoche, eine Erkältung, eine schlaflose Nacht, unerwartete Hitze.",
            "Genau hier zahlt sich das tägliche Nachlesen der Werte aus. In Pacevo wandert oder schrumpft die Qualitätseinheit, wenn Frische und Herzratenvariabilität es sagen, und der Kalender erklärt die Entscheidung. Das Wochenvolumen bewegt sich wenig, seine Verteilung viel.",
          ],
        },
      ],
    },
    "body-battery-basse-faut-il-courir": {
      chapo:
        "Ein Indikator am Tiefpunkt am Morgen ist weder grünes noch rotes Licht: Er ist eine Frage. Hier stehen die drei Dinge, mit denen man sie beantwortet — und der einzige Fall, in dem die Antwort ohne Diskussion Nein lautet.",
      avertissement:
        "Dieser Artikel handelt von Training, nicht von Medizin. Wochenlang anhaltende Müdigkeit, Schmerzen, ungewöhnliche Atemnot oder ein dauerhaft erhöhter Ruhepuls sind Gründe für einen Arztbesuch, unabhängig davon, was eine Uhr anzeigt.",
      blocs: [
        {
          h: "Was der Indikator misst — und was nicht",
          p: [
            "Body Battery ist eine proprietäre Kennzahl von Garmin. Sie ist keine direkte Messung, sondern ein Komposit aus Herzratenvariabilität, geschätztem Stress, Aktivität und Schlaf. Andere Hersteller bieten Entsprechungen unter anderen Namen, anders konstruiert.",
            "Die Folge ist wichtig: Ein solcher Wert misst nicht deine muskuläre Ermüdung. Er spiegelt den Zustand deines vegetativen Nervensystems, wie ihn ein Algorithmus aus Handgelenk-Sensoren ableitet. Deine Beine haben damit nichts zu tun.",
            "Deshalb kann er niedrig sein, während du dich gut fühlst, und in Ordnung, während du Muskelkater hast. Beides ist normal und keines davon ein Fehler der Uhr.",
          ],
        },
        {
          h: "Erste Frage: ein Tag oder ein Trend?",
          p: [
            "Ein einzelner Wert sagt fast nichts. Diese Indikatoren schwanken bei derselben Person stark von Tag zu Tag, und Martin Buchheit erinnert daran, dass herzfrequenzbasierte Größen im Kontext und als Trend zu lesen sind, nie isoliert.",
            "Ein niedriger Morgen nach einem späten Abend oder einer harten Einheit tags zuvor ist erwartbar — sogar ein Zeichen, dass die Messung funktioniert. Drei oder vier niedrige Morgen hintereinander ohne erkennbaren Grund sind eine andere Botschaft.",
          ],
        },
        {
          h: "Zweite Frage: warum ist er niedrig?",
          p: [
            "Der Algorithmus kennt die Ursache nicht. Schlafmangel, ein beginnender Infekt, Alkohol, ein zu warmes Zimmer, Jetlag, eine harte Arbeitswoche: Alles erzeugt dieselbe niedrige Zahl.",
            "Der Schlaf verdient einen eigenen Platz. Hugh Fullagars Übersichtsarbeit zeigt, dass Schlafmangel die Leistung bei Belastung und kognitive Funktionen beeinträchtigt — und müde zu laufen senkt auch die Wachsamkeit, was auf technischem Gelände oder im Verkehr zählt.",
            "Ist die Ursache erkennbar und einmalig, hat sie eine Behandlung: schlafen. Ist sie es nicht, oder sieht sie nach einem beginnenden Infekt aus, ist die Einheit nicht die Priorität.",
          ],
        },
        {
          h: "Dritte Frage: welche Einheit stand an?",
          p: [
            "Diese Frage wird vergessen, und sie ist die nützlichste. „Soll ich laufen?\" hat keine allgemeine Antwort; „soll ich DIESE Einheit machen?\" schon.",
            "Ein lockerer Vierzig-Minuten-Lauf verlangt dem Nervensystem fast nichts ab, und viele fühlen sich danach besser als davor. Eine Schwellen- oder VO2max-Einheit dagegen verlangt, sie verkraften zu können — auf einem bereits mobilisierten Organismus erzeugt sie eine mittelmäßige Einheit UND eine verlängerte Erholung.",
            "Die richtige Entscheidung ist also selten binär. Fast immer heißt sie: den Lauf behalten und die Intensität ändern, oder die Qualität um zwei Tage verschieben.",
          ],
        },
        {
          h: "Der einzige Fall, in dem es Nein heißt",
          p: [
            "Fieber, diffuser Muskelschmerz, Halsschmerzen, geschwollene Lymphknoten: Da läuft man nicht, was auch immer der Indikator sagt. Das ist keine Frage der Leistung, sondern des Risikos — intensive Belastung während eines Infekts ist alles andere als harmlos.",
            "Außerhalb dieser Lage ist ein niedriger Wert eine Einladung zu reduzieren, kein Verbot. Und wenn der Zweifel mehrere Tage bleibt, entscheidet ein Arzt, keine Uhr.",
          ],
        },
        {
          h: "Was Pacevo damit macht",
          p: [
            "Diese Werte kommen über intervals.icu und fließen in den gleitenden Plan ein. Fallen sie im Trend ab, wird die Qualitätseinheit reduziert oder verschoben, und der Kalender schreibt auf, warum.",
            "Aber die App hat nur Zugriff auf das, was durch einen Sensor geht. Sie weiß nicht, dass du etwas ausbrütest, und auch nicht, dass die Woche im Beruf hart war. Da geht dein Urteil vor.",
          ],
        },
      ],
    },
    "ia-coach-ce-quun-humain-ne-fait-pas": {
      chapo:
        "Algorithmus und Trainer werden meist als Entweder-oder dargestellt. Die eigentliche Trennlinie ist nicht Intelligenz, sondern die Häufigkeit des Hinsehens. Hier steht, was jeder sieht — und was keiner von beiden sieht.",
      blocs: [
        {
          h: "Was ein Trainer leistet und kein Programm ersetzt",
          p: [
            "Ein Trainer liest ein Gesicht. Er hört an einem Satz, dass die Trennung, der Umzug oder die schlaflose Nacht schwerer wiegen als die Trainingsbelastung. Er weiß, dass ein Athlet, der nach einer Schwellen-Einheit „alles gut\" sagt, in der Hälfte der Fälle lügt — und er weiß, in welcher Hälfte.",
            "Er trägt außerdem den langen Blick. Er entscheidet, dass eine Saison der nächsten geopfert wird, dass ein Ziel verfrüht ist, dass dieses hier zählt, weil es dir am Herzen liegt — und dass ein motivierter Athlet wegsteckt, was ein resignierter verweigert. Nichts davon lässt sich aus einer Messreihe ableiten.",
            "Schließlich passt er live an. Ein Anstieg, der härter ist als gedacht, eine Gruppe, die zu schnell losläuft, eine Wade, die im dritten Kilometer zickt: Er ändert die Einheit vor Ort, mit dem, was er sieht.",
          ],
        },
        {
          h: "Was ein Programm leistet und kein Trainer kann",
          p: [
            "Es schaut jede Nacht hin. Nicht am Montagabend am Telefon: jede Nacht, und nach jeder Einheit. Das ist der einzige Unterschied, der wirklich zählt, und er ist struktureller Natur — wer dreißig Athleten betreut, kann nicht jeden Morgen dreißig Schlafkurven durchsehen, wie gut er auch sei.",
            "Es ermüdet nicht und hat kein Ego. Es überschätzt nicht die Einheit, die es selbst verordnet hat, erinnert sich nicht besser an das letzte gute Training als an die drei mittelmäßigen, und hat keinen Stolz zu verteidigen, wenn die Daten dem Plan widersprechen.",
            "Es rechnet über Zeitfenster, die kein Gedächtnis hält. Die chronische Belastung baut sich über Wochen auf, das Verhältnis zwischen jüngster und Grundbelastung liest sich über einen gleitenden Monat. Das sind gleitende Mittelwerte: Sie werden berechnet, nicht erahnt.",
          ],
        },
        {
          h: "Die Trennlinie: Häufigkeit, nicht Intelligenz",
          p: [
            "Ein Trainer beobachtet episodisch — eine Einheit, ein Anruf, eine Nachricht. Ein Programm beobachtet durchgehend, sieht aber nur, was gemessen wird. Der erste hat Kontext und wenige Messpunkte, das zweite viele Messpunkte und keinen Kontext.",
            "Deshalb ist die Gegenüberstellung falsch gestellt. Die Frage lautet nicht „wer entscheidet besser\", sondern „wer sieht was, und wie oft\". Ein Plan, der sich nur einmal pro Woche bewegt, ignoriert konstruktionsbedingt, was am Dienstagabend passiert ist.",
          ],
        },
        {
          h: "Was das in einer echten Woche ändert",
          p: [
            "Nimm eine gewöhnliche Woche. Dienstag, Schwellen-Einheit wie geplant. Mittwoch, kurze Nacht und Herzratenvariabilität deutlich unter der Norm. Donnerstag stand eine Qualitätseinheit im Plan.",
            "Ohne tägliche Durchsicht bleibt der Donnerstag: Er wurde am Sonntag geschrieben. Mit täglicher Durchsicht wird er reduziert, und die Qualität wandert auf Samstag, wenn die Werte zurück sind. Das Wochenvolumen ändert sich kaum; seine Verteilung schon — und sie entscheidet über den Verschleiß.",
            "Diese Logik — den Anstieg der Belastung steuern statt ihrer rohen Menge — steht im Zentrum von Tim Gabbetts Arbeit zum Paradox von Training und Verletzung: Oft sind es die schnellen Belastungssprünge, mehr als die hohe Belastung selbst, die den Athleten exponieren.",
          ],
        },
        {
          h: "Die Grenze, und sie gehört gesagt",
          p: [
            "Ein Programm entscheidet aus dem, was es misst. Was es nicht misst, existiert für es nicht: ein beginnender Schmerz, ein Trauerfall, mentale Last im Beruf, ein Schuh am Ende seines Lebens. Es wird sie nie sehen, und keine künftige Version auch, solange sie nicht durch einen Sensor gehen.",
            "Auch die Indikatoren selbst verlangen Vorsicht. Martin Buchheit hat gezeigt, dass herzfrequenzbasierte Messgrößen je nach Kontext, Zeitpunkt und Belastungsart nicht dieselbe Geschichte erzählen: Ein isolierter Wert bedeutet nichts, es ist der Trend, der informiert.",
            "Die ehrliche Schlussfolgerung lautet also nicht „der Algorithmus ersetzt\". Sondern: Er schaut täglich auf das, was ein Mensch nur punktuell betrachten kann, und versteht nichts von dem, was ein Mensch auf einen Blick erfasst. Wer besser wird, gibt jedem das, was er kann.",
          ],
        },
      ],
    },
    "vfc-et-charge-voir-la-fatigue-arriver": {
      chapo:
        "Drei Kurven und eine Messung am Morgen. Was jede sagt, was sie nicht sagt, und warum erst ihre Kreuzung — nie ein einzelner Wert — erlaubt, zu reduzieren, bevor etwas bricht.",
      blocs: [
        {
          h: "Die drei Kurven: was CTL, ATL und TSB bedeuten",
          p: [
            "Das Modell der meisten Trainingsplattformen geht auf Eric Banisters Arbeiten zur Belastungsantwort zurück. Es besteht aus drei Zahlen, alle aus derselben Reihe von Einheiten abgeleitet.",
            "Die chronische Belastung, oft CTL genannt, ist ein langer gleitender Mittelwert — etwa sechs Wochen. Sie ist deine Grundform: Sie steigt langsam, fällt langsam und steht für das, was dein Körper gewohnt ist zu verkraften.",
            "Die akute Belastung, ATL, ist dasselbe über ein kurzes Fenster von etwa einer Woche. Sie ist deine jüngste Ermüdung: Sie steigt nach einer harten Einheit schnell und fällt in Ruhe schnell.",
            "Die Frische, TSB, ist schlicht die Differenz beider. Negativ heißt: Du verkraftest gerade mehr als üblich. Positiv heißt: Du bist erholt — und das ist es, was man am Wettkampftag will, nicht im Aufbau.",
          ],
        },
        {
          h: "Die Herzratenvariabilität: was sie wirklich misst",
          p: [
            "Die Herzratenvariabilität, kurz HRV, misst keine Ermüdung. Sie misst den Abstand zwischen aufeinanderfolgenden Schlägen, der das Gleichgewicht der beiden Äste des vegetativen Nervensystems widerspiegelt. Eine niedrige HRV zeigt an, dass dein Organismus mobilisiert ist; sie sagt nicht, warum.",
            "Diese Unterscheidung ändert in der Praxis alles. Eine Nacht mit Alkohol, ein beginnender Infekt, ein zu warmes Zimmer, Jetlag oder Ärger im Beruf senken die HRV genauso wie ein zu hartes Training. Die Messung stimmt; die Deutung „ich bin übertrainiert\" nicht.",
            "Zweite Vorsicht: Ein einzelner Wert taugt nichts. Die HRV schwankt bei derselben Person stark von Tag zu Tag. Was informiert, ist der Abstand zu DEINER Basis — dem Mittel deiner letzten Tage — und die Richtung des Trends. Buchheit betont genau das: Herzfrequenzbasierte Größen gehören im Kontext gelesen, nicht isoliert.",
          ],
        },
        {
          h: "Warum beide gekreuzt werden müssen",
          p: [
            "Getrennt betrachtet irren beide Indikatorenfamilien auf vorhersehbare Weise.",
            "Die Belastung allein weiß nichts von deinem Leben. Sie sieht, dass du diese Woche dreimal gelaufen bist; dass du fünf Stunden pro Nacht geschlafen hast, entgeht ihr. Also verordnet sie weiter, als wäre alles in Ordnung.",
            "Die HRV allein weiß nichts von deinem Training. Sie sieht einen niedrigen Wert; sie kann eine bewusst harte Woche — in der negative Frische normal und gewollt ist — nicht von einem Abgleiten in die Erschöpfung unterscheiden.",
            "Gekreuzt korrigieren sie einander. Negative Frische bei stabiler HRV ist akzeptierte Belastung: Der Plan läuft weiter. Negative Frische mit mehrere Tage abfallender HRV ist ein Warnsignal: reduzieren. Eine niedrige HRV bei geringer Belastung hat vermutlich nichts mit dem Laufen zu tun.",
          ],
        },
        {
          h: "Was Pacevo konkret damit macht",
          p: [
            "Diese Werte kommen über intervals.icu von deiner Uhr — Schlaf, HRV, Ruhepuls, die Belastung jeder Einheit. Mit Premium liest Pacevo sie jede Nacht und nach deinen Trainings neu und schreibt den gleitenden Sieben-Tage-Plan um, wenn sie sich ändern.",
            "Reduzieren heißt nicht, die Woche zu streichen. In der Praxis wandert die Qualitätseinheit, ihr intensiver Teil wird gekürzt, oder ein Lauf wird durch einen ruhigen ersetzt — das Volumen bewegt sich wenig, die Intensität viel.",
            "Und der Kalender schreibt das WARUM auf. Das ist im Alltag der wichtigste Punkt: Einen Plan, den man nicht versteht, umgeht man. Einen Plan, der sagt „deine Variabilität liegt seit drei Tagen unter deiner Basis, die Schwellen-Einheit wandert auf Samstag\", befolgt man.",
          ],
        },
        {
          h: "Was es nicht leistet",
          p: [
            "Es sagt keine Verletzung voraus. Der Belastungsanstieg ist ein Faktor unter mehreren — Biomechanik, Untergrund, Material, Verletzungsgeschichte und Schlaf zählen ebenso, und nichts davon passt in drei Kurven.",
            "Es ersetzt dein Urteil nicht. Ein Schmerz, der sich festsetzt, ein Missempfinden, das deinen Laufstil verändert, eine Müdigkeit, die trotz normaler Werte bleibt: Das sind Gründe aufzuhören, was auch immer ein Dashboard sagt. Ein Modell hat immer recht über das, was es misst, und unrecht über alles andere.",
          ],
        },
      ],
    },
    "quelle-application-coaching-running-2027-six-questions": {
      chapo:
        "Ein Vergleich aus der Feder des Anbieters einer der verglichenen Apps ist wenig wert. Hier sind stattdessen sechs Fragen, die du jeder App stellen kannst, auch unserer, mit dem, was die Literatur dazu sagt, wenn sie etwas dazu sagt. Unsere eigenen Antworten stehen am Ende, Grenzen inbegriffen.",
      avertissement:
        "Dieser Artikel spricht über Schmerzen und Gesundheitsdaten, ohne medizinischen Rat zu geben. Eine Trainings-App ist kein Behandler: Anhaltende Schmerzen gehören zu einer Ärztin, einem Arzt oder in die Physiotherapie.",
      blocs: [
        {
          h: "1. Ändert sich der Plan, wenn sich deine Woche ändert?",
          p: [
            "Ein auf zwölf Wochen festgelegter Plan setzt voraus, dass du jede Einheit absolvierst, in der richtigen Reihenfolge und ausgeruht. Eine echte Woche enthält eine verpasste Einheit, eine kurze Nacht, eine Reise.",
            "Die Frage ist einfach: Was wird aus dem Rest des Plans, wenn eine Einheit ausfällt? Lautet die Antwort „nichts“, hast du ein Dokument, keinen Coach.",
            "Das lässt sich in der Testphase prüfen: Lass eine Einheit aus und sieh nach, was sich bewegt.",
          ],
        },
        {
          h: "2. Kommt die Einheit auf deiner Uhr an?",
          p: [
            "„Kompatibel mit deiner Uhr“ meint zwei sehr verschiedene Dinge. Entweder LIEST die App deine Läufe im Nachhinein. Oder sie SCHICKT die Einheit des Tages ans Handgelenk, mit ihren Abschnitten und Zielwerten.",
            "Nur das Zweite erspart dir, ein Intervalltraining auswendig zu lernen oder zwischen zwei Wiederholungen das Handy herauszuholen. Frag nach der Liste der Marken, die die Einheit empfangen, nicht nach der Liste der „synchronisierten“ Marken.",
          ],
        },
        {
          h: "3. Woran misst sie deine Intensität?",
          p: [
            "Ein Schweizer Team um Rahel Gilgen-Ammann hat acht GPS-Sportuhren in drei Arten von Umgebung getestet (Stadt, Wald, Leichtathletikbahn), beim Gehen, Laufen und Radfahren (JMIR mHealth and uHealth, 2020). Über alle Umgebungen und Aktivitäten hinweg liegt der mittlere absolute Distanzfehler je nach Uhr zwischen 3,2 % und 6,1 %, und die Distanzen sind in der Stadt und im Wald ungenauer als auf der Bahn.",
            "Was folgt, ist unsere Überlegung, kein Ergebnis der Studie, die Distanzen misst und keine Tempi: Das am Handgelenk angezeigte Tempo wird über wenige Sekunden berechnet, also aus sehr wenigen Positionen. Eine App, die deine Einheit am rohen Tempo bewertet, kann dir im Unterholz eine Abweichung vorwerfen, die du nie begangen hast.",
            "Frag also, ob die Intensität auch an der Herzfrequenz gemessen wird, die von keinem Satelliten abhängt.",
          ],
        },
        {
          h: "4. Was macht sie, wenn die Daten fehlen?",
          p: [
            "Ohne Test und ohne Verlauf kennt keine Software deine maximale aerobe Geschwindigkeit oder deine maximale Herzfrequenz. Die Versuchung ist groß, trotzdem einen „Standardwert“ anzuzeigen, weil ein leerer Bildschirm weniger beruhigt als eine Zahl.",
            "Ein erfundener Wert erzeugt falsche Tempi und Zonen, die mit derselben Sicherheit präsentiert werden wie eine Messung. Die richtige Antwort ist weniger schmeichelhaft: sagen, dass die Daten fehlen, und einen Test anbieten.",
          ],
        },
        {
          h: "5. Welche Steigerungsregel wendet sie an, und was macht sie mit Schmerzen?",
          p: [
            "Die meistzitierte Regel, den Umfang um nicht mehr als 10 % pro Woche zu steigern, wurde in mindestens einer randomisierten Studie geprüft. Buist und Kollegen (2008) teilten 532 Laufanfänger, die sich auf einen 6,7-km-Lauf vorbereiteten, auf ein nach dieser Regel aufgebautes, abgestuftes 13-Wochen-Programm und ein 8-wöchiges Standardprogramm auf. Laufbedingte Verletzungen: 20,8 % in der ersten Gruppe, 20,3 % in der zweiten (P = 0,90).",
            "Bei diesen Anfängern hat das auf der 10-%-Regel aufgebaute Programm die Verletzungen gegenüber dem Standardprogramm also nicht verringert. Eine App, die diese Regel als Schutz darstellt, behauptet mehr, als diese Studie gefunden hat. Frag lieber, wie sie abrupte Belastungssprünge vermeidet.",
            "Und frag, was sie mit einem gemeldeten Schmerz macht. Sie kann die Woche entlasten und dich an eine medizinische Fachperson verweisen. Eine Diagnose darf sie nicht stellen.",
          ],
        },
        {
          h: "6. Was geschieht mit deinen Gesundheitsdaten?",
          p: [
            "Herzfrequenz, Schlaf, Gewicht, Schmerzen: Das sind Gesundheitsdaten, die das europäische Recht strenger schützt als andere.",
            "Drei Dinge solltest du in der Datenschutzerklärung lesen, bevor du ein Konto anlegst: wo die Datenbank gehostet wird, welche Auftragsverarbeiter was erhalten (vor allem die KI-Anbieter) und wie du deine Daten löschen lassen kannst. Eine Erklärung, die ihre Auftragsverarbeiter nicht nennt, beantwortet die Frage nicht.",
          ],
        },
        {
          h: "Unsere Antworten, Grenzen inbegriffen",
          p: [
            "Pacevo wird vom Autor dieses Artikels herausgegeben: Lies das Folgende als Antwort einer interessierten Partei.",
            "Der Plan umfasst gleitende sieben Tage und wird aus deinen tatsächlichen Einheiten neu berechnet, nach festen Regeln und nicht durch ein Sprachmodell. Der Kalender zeigt die Überlegung hinter dem Plan: Ziel, letzte Einheit, Gründe für eine Entlastung.",
            "Mit Premium und in der Testphase geht die Einheit auf deine Uhr: Garmin, COROS, Suunto, Wahoo, Amazfit oder Huawei. Die Apple Watch empfängt sie über eine iPhone-App eines Drittanbieters, Intervals Companion. Polar empfängt die Einheit nicht: Deine Läufe kommen in Pacevo an, und du verfolgst deine Einheit in der App. Zur Intensität ist unsere Antwort begrenzt: Pacevo liest über intervals.icu die von deiner Uhr aufgezeichneten GPS-Spuren und korrigiert keinen ihrer Fehler.",
            "Keine maximale aerobe Geschwindigkeit und keine maximale Herzfrequenz wird als Standardwert wie eine Messung angezeigt: Fehlen die Daten, sagt die App das.",
            "Eine schmerzende Zone, die mit 4 von 10 oder mehr gemeldet wird, streicht eine Qualitätseinheit aus dem Budget der laufenden Woche. Die App stellt keine Diagnose.",
            "Die Datenbank wird in der Europäischen Union gehostet, in Frankfurt. KI-verfasste Analysen übermitteln Trainingsdaten an Google (Gemini); die vollständige Liste der Auftragsverarbeiter steht auf unserer Datenschutzseite.",
            "Nun zu unseren Grenzen. Garmin und Polar lassen sich direkt mit Pacevo verbinden; für andere Uhren brauchst du ein intervals.icu-Konto. Sind Garmin oder Polar direkt verbunden, kommen deine Einheiten von vorher nicht an, und die späteren kommen ohne ihre GPS-Spur. Wer Garmin direkt verbindet, bekommt außerdem dauerhaft keine von der KI verfassten Texte mehr. Wenn dir deine Spuren oder diese Texte wichtig sind, verbinde dich über intervals.icu, mit Garmin wie mit Polar. Der Fahrradcomputer von Hammerhead lässt sich ebenfalls direkt verbinden, nur für deine Radfahrten: Die der letzten 30 Tage kommen auch an, aber ebenfalls ohne GPS-Spur. Die Krafteinheit wird nicht ans Handgelenk geschickt. Und Pacevo veröffentlicht keine Ergebniszahlen, weder Erfolgsquoten noch gewonnene Minuten: Es hat noch keine gemessen.",
          ],
        },
        {
          h: "Was dieser Artikel nicht tut",
          p: [
            "Er stellt keine Rangliste der Apps auf dem Markt auf. Eine Rangliste, die einer der Gelisteten führt, ist nichts wert, und ihre Funktionen ändern sich schneller als ein Artikel.",
            "Die sechs Fragen dagegen veralten nicht: Stell sie jeder App, während ihrer Testphase, bevor du zahlst.",
          ],
        },
      ],
    },
  },
  es: {
    "deficit-energetique-relatif-reds-coureur": {
      chapo:
        "El tema más importante de este blog, y el menos contado. Cuando lo que comes deja de cubrir lo que gastas, no es el rendimiento lo primero que cae — son el hueso, las hormonas y la inmunidad.",
      avertissement:
        "Este artículo describe un síndrome médico reconocido. No es una herramienta de diagnóstico ni sustituye una consulta. Si te reconoces en varios de los signos descritos, háblalo con un médico o un dietista deportivo — y si la relación con la comida es fuente de sufrimiento, con un profesional de salud mental.",
      blocs: [
        {
          h: "De qué hablamos",
          p: [
            "El Comité Olímpico Internacional publica desde 2014 un consenso sobre lo que hoy llama REDs — Relative Energy Deficiency in Sport. Su versión de 2023 es la referencia actual, y es explícita: el problema no es el peso, es la DISPONIBILIDAD ENERGÉTICA.",
            "La disponibilidad energética es lo que le queda al organismo para vivir una vez pagado el entrenamiento. Un corredor puede comer mucho y estar en déficit si entrena más; otro puede comer poco y estar bien si corre poco. La cifra de la báscula no dice nada de eso.",
            "Por eso el síndrome afecta también a hombres, y a atletas de peso perfectamente corriente. La imagen del corredor esquelético es una imagen, no un criterio.",
          ],
        },
        {
          h: "Qué daña, y en qué orden",
          p: [
            "El cuerpo no se detiene de golpe: apaga funciones por orden de prioridad, y el rendimiento no es lo primero que se sacrifica. El consenso del COI describe una afectación de múltiples sistemas.",
            "El hueso primero, y es lo más caro: la densidad mineral se degrada y aparecen las fracturas de estrés. Fracturas de estrés repetidas en un corredor por lo demás serio deben plantear la cuestión del aporte, no solo la del volumen.",
            "Las hormonas después. En la mujer, la amenorrea — la ausencia de regla — es el signo más visible, y nunca es normal en una deportista. En el hombre, la caída de testosterona es más silenciosa pero igual de real.",
            "Luego la inmunidad, el sueño, el ánimo, la capacidad de recuperar. En esa fase el atleta entrena igual y progresa cada vez menos — y su conclusión habitual es que no hace bastante.",
          ],
        },
        {
          h: "Los signos que deben alertarte",
          p: [
            "Estancamiento o retroceso pese a mantener el entrenamiento. Lesiones óseas repetidas. Frío inhabitual. Sueño que se degrada sin causa. Libido a la baja. En la mujer, reglas irregulares o ausentes.",
            "Ninguno de estos signos prueba nada por separado — todos tienen otras causas posibles. Es su ACUMULACIÓN en alguien que entrena mucho y come poco lo que debe llevar a consultar.",
            "Una trampa frecuente: la variabilidad cardíaca y la frecuencia cardíaca en reposo pueden mantenerse correctas mucho tiempo. Un reloj no detecta este síndrome, y la ausencia de alerta en un panel no equivale a luz verde.",
          ],
        },
        {
          h: "El caso particular de la pérdida de peso buscada",
          p: [
            "Querer perder peso corriendo es legítimo, y muchos lo hacen sin problema. El riesgo no aparece con la intención sino con el RITMO: es un déficit demasiado grande, sostenido demasiado tiempo, a la vez que sube la carga de entrenamiento, lo que bascula hacia los REDs.",
            "De ahí dos reglas simples. Un déficit se abre despacio, y nunca durante un bloque duro ni justo antes de una carrera. Y existe un suelo por debajo del cual perder más no aporta nada al rendimiento y cuesta salud.",
          ],
        },
        {
          h: "Qué hace Pacevo con este tema",
          p: [
            "El modo pérdida de peso de la app está construido sobre esta lógica y no sobre la mera velocidad de pérdida. El déficit diario está limitado, la pérdida buscada está acotada en porcentaje de peso por semana, y el cálculo se detiene en un suelo — por debajo de un índice de masa corporal de 21 se impone el mantenimiento.",
            "El seguimiento del peso, el del gasto y el de las proteínas están separados del déficit en sí, para que alguien pueda pesarse sin que eso dispare mecánicamente una restricción.",
            "Nada de esto sustituye a un profesional. Lo que el software puede hacer es negarse a proponer lo que sería poco razonable — y ya es mucho, porque el primer reflejo de un corredor frustrado es hacer más y comer menos.",
          ],
        },
      ],
    },
    "renforcement-courir-plus-vite-sans-courir": {
      chapo:
        "Es uno de los vínculos mejor establecidos de la literatura de resistencia, y es la sesión que casi todo el mundo se salta. Qué mejora, qué no, y cómo es para un corredor.",
      blocs: [
        {
          h: "Lo que dice la revisión de referencia",
          p: [
            "La revisión sistemática de Richard Blagrove publicada en Sports Med en 2018 examinó el efecto del entrenamiento de fuerza sobre los determinantes fisiológicos del rendimiento en medio fondo y fondo. Su conclusión es nítida: el trabajo de fuerza mejora la economía de carrera sin degradar el consumo máximo de oxígeno.",
            "La economía de carrera es el coste energético de un ritmo dado. Dos corredores con el mismo VO2máx no hacen el mismo crono si uno gasta menos para ir a la misma velocidad. Es una palanca de rendimiento por derecho propio, y más accesible que el VO2máx cuando ya llevas unos años entrenando.",
            "Segundo efecto, menos visible: la fuerza actúa sobre la tolerancia a las cargas repetidas. Quien encaja mejor entrena con más regularidad, y la regularidad hace más por la progresión que cualquier sesión aislada.",
          ],
        },
        {
          h: "Lo que no es",
          p: [
            "No es culturismo estético, y el miedo a «coger volumen» no tiene fundamento: las cargas pesadas a pocas repeticiones desarrollan sobre todo el mando nervioso.",
            "Tampoco sustituye a correr. La fuerza se añade a un plan de carrera, no lo reemplaza — y menos aún reemplaza al rodaje suave.",
            "Por último, no es una garantía contra la lesión. La progresión de la carga, el sueño, el historial y el terreno también cuentan. La fuerza es un factor entre otros, simplemente uno de los más fáciles de añadir.",
          ],
        },
        {
          h: "Cómo es en concreto",
          p: [
            "Una o dos sesiones por semana bastan, y son cortas. Lo esencial cabe en unos pocos movimientos de cadena posterior y apoyos: sentadilla, zancada, peso muerto rumano, subida al cajón y trabajo unilateral — correr es un ejercicio sobre una pierna cada vez.",
            "Dos reglas de colocación evitan la mayoría de los problemas. No pongas una sesión de fuerza pesada la víspera de una sesión de calidad. Y colócala más bien DESPUÉS de una carrera en el día que antes, para no correr con las piernas ya vaciadas.",
            "En periodos de carga alta la sesión se mantiene pero se aligera. Suprimirla del todo durante las ocho semanas más duras es perder la adaptación justo cuando más protege.",
          ],
        },
        {
          h: "El caso del trail",
          p: [
            "En bajada, el músculo frena alargándose — un modo de contracción especialmente traumático, y es el que produce los cuádriceps de madera del día siguiente.",
            "Es un caso en que la fuerza se especifica: trabajo excéntrico y, sobre todo, bajadas en el entrenamiento. Ningún gimnasio sustituye el haber bajado, varias veces, lo que la carrera te pedirá bajar.",
          ],
        },
        {
          h: "Dónde está en la app",
          p: [
            "Pacevo integra la fuerza en el programa en lugar de dejarla al margen: la guía de refuerzo es accesible desde el espacio de entrenamiento, y el contexto del entrenador prevé una o dos sesiones semanales al construir el plan.",
            "La sesión de fuerza no se envía al reloj — el reloj recibe las sesiones de carrera. Es un límite de la cadena de sincronización, no un olvido.",
          ],
        },
      ],
    },
    "cycle-menstruel-et-entrainement-ce-que-dit-la-meta-analyse": {
      chapo:
        "Muchas apps venden una periodización ajustada al ciclo. El metaanálisis de referencia es bastante más prudente que ese discurso, y esa prudencia es en sí misma la información más útil.",
      avertissement:
        "Este artículo resume literatura científica general. Reglas ausentes, muy dolorosas o muy abundantes no son un asunto de entrenamiento sino médico.",
      blocs: [
        {
          h: "Lo que encontró el metaanálisis",
          p: [
            "Kelly McNulty y su equipo publicaron en 2020 en Sports Med una revisión sistemática con metaanálisis sobre el efecto de la fase del ciclo menstrual en el rendimiento en mujeres eumenorreicas — es decir, con ciclo regular y sin anticoncepción hormonal.",
            "Su conclusión tiene dos partes, y la segunda pesa tanto como la primera. Existe un efecto de la fase del ciclo sobre el rendimiento, pero es de PEQUEÑA magnitud. Y la calidad de los estudios disponibles es en general baja, lo que obliga a prudencia al interpretar.",
            "Sobre todo, la variabilidad entre individuos es considerable. Lo que el ciclo hace a una atleta no predice lo que hace a otra, y por eso una regla general del tipo «apretar en fase folicular, levantar el pie en lútea» se equivoca a menudo.",
          ],
        },
        {
          h: "Por qué una periodización rígida se equivoca",
          p: [
            "Una periodización basada en el calendario supone dos cosas: que tu ciclo es regular y que tu respuesta se parece a la media. Ambas hipótesis son frágiles, y la segunda queda contradicha por la variabilidad observada.",
            "También tiene un coste: renunciar por principio a una sesión de calidad durante una parte de cada mes retira una porción nada despreciable del trabajo intenso del año. Sobre la base de un efecto que la literatura califica de pequeño, es un mal cambio.",
            "Añádase que muchas mujeres usan anticoncepción hormonal, lo que cambia el cuadro — el metaanálisis citado se refiere específicamente a mujeres sin anticoncepción hormonal, y una revisión distinta se ocupó de los anticonceptivos orales.",
          ],
        },
        {
          h: "Lo que funciona mejor: observar en vez de presumir",
          p: [
            "El enfoque defendible es individual. Anota, ciclo tras ciclo, dónde caen las sesiones que salen mal, las sensaciones de piernas pesadas, el sueño y el apetito. Al cabo de unos meses aparece un patrón — o no aparece, y eso también es una respuesta.",
            "Si aparece, el ajuste se hace sobre TU patrón, no sobre una media poblacional. Y suele referirse menos a anular una sesión que a desplazarla cuarenta y ocho horas.",
            "Dos puntos prácticos quedan fuera del debate sobre el rendimiento y merecen tratarse aparte: el hierro, cuyas necesidades aumentan con las pérdidas menstruales, y los síntomas dolorosos, que son un asunto médico y no un plan de entrenamiento.",
          ],
        },
        {
          h: "El vínculo con los REDs",
          p: [
            "Un punto no es un matiz sino una alarma: la ausencia de regla en una deportista nunca es normal. Es uno de los signos más visibles del déficit energético relativo descrito por el consenso del COI.",
            "El atajo «entreno mucho, por eso» está extendido y es falso. Un ciclo que desaparece es una señal que se lleva a un médico, no una adaptación al entrenamiento.",
          ],
        },
        {
          h: "Lo que propone Pacevo, y lo que no hace",
          p: [
            "La app permite activar un seguimiento del ciclo: la fase entra entonces en el contexto del entrenador igual que el sueño, la variabilidad cardíaca o la carga, y pesa en el reparto de la intensidad.",
            "Está desactivado por defecto, y es deliberado. Es un dato de salud íntimo, y nada justifica recogerlo de alguien que no lo ha pedido explícitamente.",
            "Lo que la app no hace: decidir por ti que una fase es mala. Cruza la información con el resto, y el calendario explica su decisión — lo que te deja la posibilidad de contradecirla, que es justamente el objetivo.",
          ],
        },
      ],
    },
    "ravitaillement-marathon-quoi-quand-combien": {
      chapo:
        "Las recomendaciones de hidratos durante el esfuerzo son objeto de un consenso bastante estable en la literatura. Aquí está lo que dice, de dónde vienen las cifras, y por qué el punto más importante no es la cantidad sino el entrenamiento de tu intestino.",
      avertissement:
        "Este artículo resume recomendaciones generales procedentes de publicaciones científicas. No sustituye el consejo de un médico o un dietista, en particular en caso de trastorno digestivo, diabetes, embarazo o tratamiento en curso.",
      blocs: [
        {
          h: "Por qué existe el tema",
          p: [
            "El cuerpo almacena una cantidad limitada de glucógeno — en el hígado y en los músculos. En un esfuerzo de resistencia prolongado, esa reserva se convierte en el factor limitante mucho antes que los propios músculos. Es la causa fisiológica de lo que los corredores llaman el muro.",
            "Aportar hidratos durante el esfuerzo no sirve para «tener energía» en un sentido vago: sirve para ahorrar una reserva que no se puede agrandar el día de la carrera.",
          ],
        },
        {
          h: "Cuánto: lo que dice el consenso",
          p: [
            "La síntesis de Asker Jeukendrup publicada en Sports Med en 2014 propone una escala según la duración del esfuerzo más que una cifra única. En torno a 30 a 60 gramos de hidratos por hora para un esfuerzo de una a dos horas y media; hasta unos 90 gramos por hora más allá, pero con una condición precisa, desarrollada justo debajo.",
            "El posicionamiento conjunto del American College of Sports Medicine sobre nutrición y rendimiento, publicado en 2016, va en el mismo sentido y sitúa esos aportes en la alimentación general del atleta.",
            "Estos rangos son amplios a propósito. El peso, el ritmo, el calor y la tolerancia individual mueven el cursor, y la diferencia entre dos corredores del mismo nivel es considerable.",
          ],
        },
        {
          h: "La condición que todo el mundo olvida: dos azúcares, no uno",
          p: [
            "La glucosa atraviesa la pared intestinal por un transportador que se satura — eso es lo que limita la absorción en torno a 60 gramos por hora. La fructosa usa un transportador distinto, que no se satura al mismo tiempo.",
            "Por eso los aportes altos se basan en una mezcla de glucosa y fructosa. Buscar 90 gramos por hora solo con glucosa no los hará pasar: el excedente se queda en el intestino, y ahí nacen los problemas digestivos que arruinan un final de carrera.",
            "En concreto, esto significa leer la etiqueta. Un producto que anuncia una proporción de dos a uno entre glucosa y fructosa está diseñado para eso; otro no.",
          ],
        },
        {
          h: "Cuándo: la carrera empieza antes de la salida",
          p: [
            "Los días previos, el objetivo es salir con las reservas llenas, lo que pasa por una alimentación rica en hidratos y un volumen de entrenamiento reducido — el afinamiento juega aquí tanto como el plato.",
            "Por la mañana, una comida digestible unas horas antes de la salida, hecha de lo que ya has probado. No es el día de estrenar un pan nuevo.",
            "Durante, la regla más útil es empezar pronto y fraccionar. Esperar a tener hambre ya es tarde: el vaciado gástrico lleva tiempo, y recuperar en una toma masiva es exactamente lo que el intestino rechaza.",
          ],
        },
        {
          h: "Beber: a la sed, y pensar en el sodio",
          p: [
            "La recomendación de inundar el organismo se ha abandonado. Beber a la sed sigue siendo la referencia más segura para la mayoría, y beber muchísima agua pura en un esfuerzo largo expone a un peligro real — la hiponatremia, una dilución del sodio sanguíneo.",
            "Con calor fuerte o cuando sudas mucho, el aporte de sodio cuenta tanto como el volumen de bebida. La mayoría de bebidas deportivas lo contienen; el agua sola no.",
          ],
        },
        {
          h: "El punto más importante: entrenar el intestino",
          p: [
            "El intestino se adapta a lo que se le pide con regularidad. Un corredor que nunca se alimenta en el entrenamiento y absorbe 90 gramos por hora el día de la carrera expone su estómago a una carga inédita en el peor momento.",
            "La consecuencia práctica es simple, y la que menos se sigue: las tiradas largas son el lugar donde se prueba el avituallamiento. Mismos productos, mismas cantidades, mismos intervalos que el día de la carrera. El plan de nutrición se ensaya en el entrenamiento, exactamente igual que el ritmo.",
          ],
        },
        {
          h: "Después",
          p: [
            "La reposición del glucógeno es más rápida en las horas siguientes al esfuerzo, lo que importa cuando se encadenan carreras, mucho menos cuando la siguiente es dentro de tres semanas.",
            "Para una carrera objetivo, el verdadero tema del después no es la ventana metabólica: es dejar que baje la carga antes de volver a empezar.",
          ],
        },
      ],
    },
    "chaussure-de-trail-ce-qui-compte-avant-la-marque": {
      chapo:
        "Este artículo anunciaba una «comparativa según tu pisada»: habría hecho falta puntuar modelos concretos, con criterios que no medimos, y la clasificación estaría caducada al salir la siguiente colección. Aquí están, en su lugar, los cuatro parámetros que deciden de verdad, y lo que la literatura dice de cada uno.",
      blocs: [
        {
          h: "El peso, el único parámetro con un vínculo claramente establecido",
          p: [
            "Es el punto donde los datos son más nítidos. Los trabajos de Wouter Hoogkamer y su equipo mostraron que una modificación de la economía de carrera se traduce directamente en rendimiento sobre distancia — y la masa en los pies es una de las palancas más simples de esa economía.",
            "En la práctica: una zapatilla más pesada protege más pero cuesta en cada zancada, y el coste se paga tanto más cuanto más larga es la carrera. Es un arbitraje, no una regla — en terreno rompepiernas, la protección puede valer su peso.",
          ],
        },
        {
          h: "El drop: mucho discurso, pocas pruebas",
          p: [
            "El drop es la diferencia de altura entre talón y antepié. Es el argumento de marketing más extendido, y uno de los más débiles.",
            "El ensayo de Laurent Malisoux publicado en el American Journal of Sports Medicine comparó zapatillas de drops distintos en corredores populares: no puso de manifiesto un efecto del drop sobre el riesgo de lesión en el conjunto del grupo. Dicho de otro modo, no existe un drop «correcto» aplicable a todo el mundo.",
            "La consecuencia práctica es liberadora: elige el drop al que estás acostumbrado, y si quieres cambiar, hazlo progresivamente — es la transición brusca la que plantea problema, no el valor en sí.",
          ],
        },
        {
          h: "Los tacos: decide el terreno",
          p: [
            "Tacos profundos y separados muerden el barro y evacúan la tierra; son incómodos y se desgastan rápido en seco y en piedra. Tacos bajos agarran la roca y ruedan bien en tramos corribles; patinan en cuanto resbala.",
            "No existe, pues, una mejor suela, solo una mejor suela para TU terreno habitual. Un corredor de bosque arcilloso y uno de caliza seca no tienen la misma necesidad, y ningún test genérico lo dirá por ellos.",
          ],
        },
        {
          h: "La amortiguación y la protección: una cuestión de duración",
          p: [
            "Cuanto más largo es el esfuerzo, más se acumulan los impactos y más cuenta la amortiguación. En un formato corto y rápido, una zapatilla baja y precisa da mejor retorno del terreno.",
            "La placa de protección no se juzga por la comodidad sino por las piedras: en terreno pedregoso, su ausencia se paga al final de la carrera, cuando la planta del pie ya no perdona.",
          ],
        },
        {
          h: "Lo que cuenta más que todo lo demás: la horma",
          p: [
            "La mejor zapatilla sobre el papel es inútil si no le va a tu pie. La anchura del antepié, la sujeción del talón y el volumen varían enormemente de una marca a otra — a menudo más que los parámetros técnicos de los que todos hablan.",
            "El pie se hincha en un esfuerzo largo: probar al final del día, con los calcetines de carrera, y dejar margen por delante. Una zapatilla perfectamente ajustada en la tienda es una zapatilla pequeña en el kilómetro 40.",
          ],
        },
        {
          h: "La conclusión honesta",
          p: [
            "Ninguna clasificación puede decirte qué modelo comprar, porque los dos parámetros decisivos — tu terreno y tu pie — no figuran en ningún test.",
            "Lo que sí se puede hacer es seguir el desgaste. Pacevo registra el kilometraje por par: es un hecho medido, no una opinión, y vale más que una intuición para decidir cuándo un par está al final de su vida.",
          ],
        },
      ],
    },
    "choisir-son-premier-ultra-ce-qui-distingue-les-epreuves": {
      chapo:
        "Este artículo se titulaba «los trails franceses que no te puedes perder en 2026»: una lista con fecha que sería falsa en seis meses. Aquí están, en su lugar, los criterios que deciden si una carrera te conviene — y esos no caducan.",
      blocs: [
        {
          h: "La distancia es el peor criterio",
          p: [
            "Dos carreras de 80 km no tienen casi nada en común si una tiene 1 500 m de desnivel positivo y la otra 5 000. El desnivel decide el tiempo de pie, la proporción de marcha, la exigencia de las bajadas — y es la bajada, no la subida, la que destroza los cuádriceps.",
            "Una referencia más útil que la distancia sola es la relación entre desnivel y kilómetros. A partir de cierta pendiente media ya no se corre de verdad: se camina rápido en subida y se encaja en bajada. Ni mejor ni peor, pero exige otra preparación.",
            "Segunda referencia: el tiempo límite previsto por la organización. Dice a qué público se dirige la prueba mucho mejor que el número de kilómetros.",
          ],
        },
        {
          h: "Las barreras horarias, la limitación que se descubre tarde",
          p: [
            "La mayoría de los ultras imponen horas de paso en puntos intermedios. Que te paren en un avituallamiento por diez minutos de retraso es el fracaso más frecuente — y el más evitable.",
            "Se leen antes de inscribirse, no la víspera. Compáralas con tu ritmo real en montaña, no con tu ritmo en asfalto: la diferencia entre ambos es considerable, y ahí es donde se estrellan las proyecciones optimistas.",
          ],
        },
        {
          h: "La noche lo cambia todo",
          p: [
            "En cuanto una prueba se adentra en la noche se convierte en otro ejercicio: vigilancia degradada, terreno menos legible, frío, y una gestión del sueño que no existe en un formato corto.",
            "Un primer ultra que termina antes de la noche es una progresión más razonable que un formato nocturno a igual distancia. Si la noche es inevitable, se ensaya en el entrenamiento — al menos una tirada larga con frontal.",
          ],
        },
        {
          h: "Autonomía y avituallamientos",
          p: [
            "Algunas pruebas avituallan a menudo y en abundancia; otras imponen una autonomía larga entre dos puntos, a veces de agua. El material obligatorio se deriva de ello, y pesa.",
            "Esa información está en el reglamento. Leerla es también anticipar lo que tendrás que llevar — y por tanto lo que debes haber probado en tirada larga.",
          ],
        },
        {
          h: "Los sistemas de clasificación",
          p: [
            "Varias grandes pruebas no aceptan inscripción directa. El circuito UTMB, por ejemplo, usa un índice de rendimiento calculado sobre los resultados de los corredores, y piedras de clasificación que se obtienen en carreras con sello para entrar en el sorteo de ciertas pruebas.",
            "Son dispositivos oficiales cuyas modalidades evolucionan de un año a otro. La única fuente que hace fe es la web del organizador: consultarla antes de armar un calendario de temporada evita descubrir en enero que había que empezar el año anterior.",
          ],
        },
        {
          h: "Cómo usarlo en concreto",
          p: [
            "El calendario de Pacevo recoge las pruebas próximas con su distancia, su fecha y el enlace de inscripción. Elegir una carrera como objetivo ajusta la preparación a su fecha.",
            "Pero la app no lee los reglamentos por ti. El desnivel, las barreras horarias, la autonomía y las clasificaciones se comprueban en la web del organizador — es él quien se compromete, no nosotros.",
          ],
        },
      ],
    },
    "coach-vocal-en-course-ce-que-ca-change": {
      chapo:
        "El verdadero problema de una carrera no es la velocidad: es la gestión del ritmo. Lo que cambia una voz en el oído, lo que no puede saber, y por qué sirve sobre todo cuando estás cansado.",
      blocs: [
        {
          h: "El problema al que responde",
          p: [
            "Chester Abbiss y Paul Laursen describieron las estrategias de ritmo adoptadas en competición y cómo pesan en el resultado. La conclusión general de esa literatura es constante: el reparto del esfuerzo cuenta, y salir demasiado rápido es el error más caro.",
            "El problema es que un corredor percibe mal su ritmo, y cada vez peor a medida que se cansa. La sensación de esfuerzo aumenta mientras la velocidad baja — así que en el momento exacto en que reduces, tienes la impresión de acelerar.",
          ],
        },
        {
          h: "Lo que una pantalla no resuelve",
          p: [
            "Un reloj ya muestra el ritmo. Pero leerlo exige bajar la vista, enfocar y sobre todo comparar mentalmente esa cifra con un objetivo que llevas en la cabeza — tres operaciones que se vuelven costosas en el kilómetro 30.",
            "Hay algo peor: el ritmo instantáneo oscila mucho, sobre todo en ciudad o bajo arbolado, donde la señal satelital se degrada. Un corredor que corrige en cada oscilación produce una carrera en acordeón, más agotadora que un ritmo regular.",
          ],
        },
        {
          h: "Lo que anuncia el Ghost Runner",
          p: [
            "Al salir, una voz te recuerda el tiempo que buscas y el ritmo que debes mantener. Después, en cada kilómetro, te dice si vas al ritmo previsto, con ventaja o con retraso, y de cuántos segundos.",
            "Esa diferencia es la que ayuda a decidir. «5:12» todavía exige un cálculo; «veinte segundos de retraso» se entiende enseguida, incluso con cansancio. El tiempo de llegada estimado aparece en la pantalla del teléfono: la voz no lo dice.",
            "Y como es audio, no exige mirar a otro lado ni romper la zancada.",
          ],
        },
        {
          h: "Sus límites, y son reales",
          p: [
            "No conoce el terreno. Un tramo en cuesta ralentiza legítimamente el ritmo; el anuncio de una diferencia no es ahí una señal para acelerar, salvo que quieras quemar las piernas en una subida.",
            "Tampoco conoce tus piernas. Compara una velocidad con un objetivo; no sabe si el cuádriceps te tira desde hace diez minutos. El objetivo fijado en la salida puede volverse el objetivo equivocado a media carrera, y eso lo decides tú.",
            "Por último, correr con auricular supone seguir oyendo lo que te rodea. En carretera abierta, un solo oído — y en algunas pruebas los auriculares están prohibidos por reglamento.",
          ],
        },
        {
          h: "Cuándo sirve más",
          p: [
            "En esfuerzos largos a ritmo objetivo, donde la deriva es lenta y por tanto invisible desde dentro. En un primer intento a un crono dado, cuando aún no tienes la sensación calibrada. Y en el entrenamiento, para aprender a qué se parece de verdad el ritmo objetivo.",
            "En cambio, en series cortas no aporta nada: los esfuerzos son demasiado breves para que un anuncio por kilómetro llegue a existir.",
          ],
        },
      ],
    },
    "semi-en-moins-de-1h45-construire-le-plan": {
      chapo:
        "1h45 en un medio maratón es sostener 4:59 por kilómetro durante 21,1 km. Aquí está de dónde sale cada sesión de una preparación que apunta a ese crono, y por qué lo esencial del trabajo se hace a un ritmo bastante más lento.",
      blocs: [
        {
          h: "Lo que exige el crono, en aritmética",
          p: [
            "105 minutos para 21,0975 km dan 4:59 por kilómetro, algo más de 12 km/h. No es una opinión, es una división — y es la única cifra de este artículo que describe un rendimiento.",
            "La dificultad no es alcanzar ese ritmo: muchos corredores lo sostienen en 5 km. Es sostenerlo una hora cuarenta y cinco, lo que es un problema de resistencia mucho más que de velocidad.",
          ],
        },
        {
          h: "Por qué la mayoría del volumen se corre despacio",
          p: [
            "Es la parte más contraintuitiva de la preparación, y la que más se salta. Stephen Seiler describió lo que hacen realmente los atletas de resistencia de alto nivel: la gran mayoría de su volumen está a baja intensidad, y solo una pequeña fracción a intensidad alta. Lo que se llama distribución polarizada.",
            "La intuición dice lo contrario: si quiero correr rápido, corro rápido. El problema es que la intensidad cuesta recuperación. Correr todas las salidas a ritmo medianamente duro produce un corredor medianamente cansado de forma permanente, que nunca recupera lo suficiente para hacer una verdadera sesión de calidad.",
            "En la práctica, la resistencia de base debe ser francamente fácil: un ritmo en el que puedas hablar con frases enteras. Si tienes que interrumpirte para respirar, vas demasiado rápido.",
          ],
        },
        {
          h: "La sesión de umbral, el corazón del dispositivo",
          p: [
            "El umbral es el ritmo que se puede sostener alrededor de una hora en competición. Para un medio a 1h45, es lógicamente algo más rápido que el propio ritmo de carrera.",
            "Se trabaja por bloques — series largas, de varios minutos, con recuperaciones cortas — más que en continuo, lo que permite acumular tiempo a esa intensidad sin que la sesión se vuelva inmanejable.",
            "El trabajo a intensidad más alta también tiene su sitio. Los trabajos de Jan Helgerud comparando formatos de entrenamiento mostraron que los intervalos de alta intensidad mejoran el consumo máximo de oxígeno más que un trabajo continuo moderado. Pero es un condimento, no el plato.",
          ],
        },
        {
          h: "La tirada larga",
          p: [
            "Construye lo que las sesiones rápidas no construyen: la capacidad de aguantar. Se corre en resistencia, y su duración cuenta más que su distancia — es el tiempo de pie el que produce la adaptación.",
            "Una variante útil al final de la preparación consiste en terminar una parte al ritmo objetivo. Enseña a encontrar ese ritmo con las piernas ya cansadas, que es exactamente la situación del kilómetro 15.",
          ],
        },
        {
          h: "El afinamiento",
          p: [
            "Las últimas semanas reducen el volumen manteniendo toques de intensidad. El objetivo es llegar con una frescura positiva: la carga reciente baja, la condición de fondo se mantiene.",
            "El error clásico es querer recuperar el tiempo perdido. Una sesión dura a diez días de la salida no recupera nada — solo degrada la frescura que se acaba de construir.",
          ],
        },
        {
          h: "Lo que mueve el plan sobre la marcha",
          p: [
            "Un plan escrito ocho semanas antes supone que esas ocho semanas transcurrirán según lo previsto. Nunca lo hacen: una semana dura de trabajo, un resfriado, una noche en blanco, un calor inesperado.",
            "Ahí es donde la relectura diaria de los indicadores cobra sentido. En Pacevo, la sesión de calidad se desplaza o se aligera cuando la frescura y la variabilidad cardíaca lo dicen, y el calendario explica la decisión. El volumen de la semana se mueve poco; su reparto, mucho.",
          ],
        },
      ],
    },
    "body-battery-basse-faut-il-courir": {
      chapo:
        "Un indicador en mínimos por la mañana no es ni luz verde ni luz roja: es una pregunta. Aquí están los tres elementos que permiten responderla, y el único caso en que la respuesta es no sin discusión.",
      avertissement:
        "Este artículo habla de entrenamiento, no de medicina. Una fatiga que persiste varias semanas, un dolor, una falta de aire inhabitual o una frecuencia cardíaca en reposo duraderamente elevada son motivos de consulta médica, sean cuales sean las cifras que muestre un reloj.",
      blocs: [
        {
          h: "Lo que mide el indicador — y lo que no",
          p: [
            "Body Battery es un indicador propietario de Garmin. No es una medición directa: es un compuesto, calculado a partir de la variabilidad cardíaca, el nivel de estrés estimado, la actividad y el sueño. Otras marcas ofrecen equivalentes con otros nombres, construidos de otra forma.",
            "La consecuencia importa: un valor así no mide tu fatiga muscular. Refleja el estado de tu sistema nervioso autónomo tal como un algoritmo lo deduce de sensores en la muñeca. Tus piernas no tienen nada que ver.",
            "Por eso puede estar bajo mientras te encuentras bien, y correcto mientras tienes agujetas. Ambas situaciones son normales y ninguna es un error del reloj.",
          ],
        },
        {
          h: "Primera pregunta: ¿es un día o una tendencia?",
          p: [
            "Un valor aislado no dice casi nada. Estos indicadores varían mucho de un día a otro en la misma persona, y Martin Buchheit recuerda que las medidas derivadas de la frecuencia cardíaca deben leerse en su contexto y como tendencia, nunca aisladas.",
            "Una mañana baja tras una noche tardía o una sesión dura la víspera es esperable — es incluso señal de que la medición funciona. Tres o cuatro mañanas bajas seguidas sin nada que lo justifique es otro mensaje.",
          ],
        },
        {
          h: "Segunda pregunta: ¿por qué está bajo?",
          p: [
            "El algoritmo no conoce la causa. Falta de sueño, el inicio de una infección, el alcohol, una habitación demasiado caliente, el jet lag, una semana dura en el trabajo: todo produce la misma cifra baja.",
            "El sueño merece un lugar aparte. La revisión de Hugh Fullagar sobre el tema muestra que la privación de sueño afecta al rendimiento en el ejercicio y a las funciones cognitivas — y correr cansado degrada también la vigilancia, lo que cuenta en un sendero técnico o en ciudad.",
            "Si la causa es identificable y puntual, tiene tratamiento: dormir. Si no lo es, o si se parece al inicio de una enfermedad, la sesión no es la prioridad.",
          ],
        },
        {
          h: "Tercera pregunta: ¿qué sesión estaba prevista?",
          p: [
            "Es la pregunta que se olvida, y la más útil. «¿Hay que correr?» no tiene respuesta general; «¿hay que hacer ESTA sesión?» sí la tiene.",
            "Un rodaje suave de cuarenta minutos casi no exige nada al sistema nervioso, y muchos corredores se sienten mejor después que antes. Una sesión de umbral o de VO2máx, en cambio, exige estar en condiciones de encajarla — hacerla sobre un organismo ya movilizado produce una sesión mediocre Y una recuperación alargada.",
            "La buena decisión rara vez es binaria. Casi siempre consiste en mantener la salida y cambiar su intensidad, o desplazar la calidad dos días.",
          ],
        },
        {
          h: "El único caso en que es no",
          p: [
            "Fiebre, dolores musculares difusos, garganta tomada, ganglios: no se corre, sea cual sea el indicador. No es una cuestión de rendimiento sino de riesgo — un esfuerzo intenso durante una infección no es anodino.",
            "Fuera de esa situación, un indicador bajo es una invitación a aligerar, no una prohibición. Y si la duda persiste varios días, quien decide es un médico, no un reloj.",
          ],
        },
        {
          h: "Qué hace Pacevo con ello",
          p: [
            "Estos valores llegan vía intervals.icu y entran en el cálculo del plan móvil. Cuando caen en tendencia, la sesión de calidad se aligera o se aplaza, y el calendario escribe por qué.",
            "Pero la app solo tiene acceso a lo que pasa por un sensor. No sabe que estás incubando algo, ni que la semana ha sido dura en el trabajo. En eso, tu juicio va por delante del suyo.",
          ],
        },
      ],
    },
    "ia-coach-ce-quun-humain-ne-fait-pas": {
      chapo:
        "Se suele oponer el algoritmo al entrenador como si hubiera que elegir. La verdadera línea divisoria no es la inteligencia: es la frecuencia con la que cada uno mira. Esto es lo que ve cada uno, y lo que no ve ninguno de los dos.",
      blocs: [
        {
          h: "Lo que hace un entrenador y ningún programa sustituye",
          p: [
            "Un entrenador lee una cara. Oye en una frase que la separación, la mudanza o la noche en blanco pesan más que la carga de entrenamiento. Sabe que un atleta que dice «estoy bien» al terminar una sesión de umbral miente una vez de cada dos, y sabe cuál de las dos.",
            "Además tiene una visión larga. Decide que una temporada se sacrificará por la siguiente, que un objetivo es prematuro, que este importa porque te importa a ti — y que un atleta motivado encaja lo que uno resignado rechaza. Nada de eso se deduce de una serie de mediciones.",
            "Por último, ajusta en directo. Una cuesta más dura de lo previsto, un grupo que sale demasiado rápido, un gemelo que tira en el tercer kilómetro: cambia la sesión sobre la marcha, con lo que ve.",
          ],
        },
        {
          h: "Lo que hace un programa y ningún entrenador puede hacer",
          p: [
            "Mira todas las noches. No el lunes por teléfono: todas las noches, y después de cada sesión. Es la única diferencia que cuenta de verdad, y es estructural — quien sigue a treinta atletas no puede releer treinta curvas de sueño cada mañana, por bueno que sea.",
            "No se cansa y no tiene ego. No sobrevalora la sesión que él mismo prescribió, no recuerda mejor el último buen entrenamiento que los tres mediocres, y no tiene orgullo que defender cuando los datos contradicen el plan.",
            "Calcula sobre ventanas que ninguna memoria sostiene. La carga crónica se construye durante semanas; la relación entre carga reciente y carga de fondo se lee sobre un mes móvil. Son medias móviles: se calculan, no se intuyen.",
          ],
        },
        {
          h: "La línea divisoria: la frecuencia, no la inteligencia",
          p: [
            "Un entrenador observa por episodios — una sesión, una llamada, un mensaje. Un programa observa en continuo, pero solo ve lo que se mide. El primero tiene contexto y pocos puntos de medida; el segundo, muchos puntos de medida y ningún contexto.",
            "Por eso la oposición está mal planteada. La pregunta no es «quién decide mejor» sino «quién ve qué, y cada cuánto». Un plan que solo se mueve una vez por semana ignora por construcción lo que pasó el martes por la noche.",
          ],
        },
        {
          h: "Lo que cambia en una semana real",
          p: [
            "Tomemos una semana corriente. Martes, sesión de umbral tal como estaba prevista. Miércoles, noche corta y variabilidad cardíaca claramente por debajo de lo normal. Jueves, había una sesión de calidad programada.",
            "Sin relectura diaria, el jueves se mantiene: se escribió el domingo. Con relectura diaria, se aligera y la calidad se traslada al sábado, cuando los indicadores han vuelto. El volumen de la semana casi no cambia; su reparto sí — y es el reparto el que decide el desgaste.",
            "Esta lógica — pilotar la progresión de la carga en vez de su cantidad bruta — está en el centro del trabajo de Tim Gabbett sobre la paradoja entre entrenamiento y lesión: a menudo son las subidas rápidas de carga, más que la carga alta en sí, las que exponen al atleta.",
          ],
        },
        {
          h: "El límite, y hay que decirlo",
          p: [
            "Un programa decide a partir de lo que mide. Lo que no mide no existe para él: un dolor que empieza, un duelo, una carga mental en el trabajo, una zapatilla al final de su vida. Nunca los verá, y ninguna versión futura los verá mientras no pasen por un sensor.",
            "Los propios indicadores exigen prudencia. Martin Buchheit mostró que las medidas derivadas de la frecuencia cardíaca no cuentan todas la misma historia según el contexto, el momento y el tipo de esfuerzo: un valor aislado no significa nada, es la tendencia la que informa.",
            "La conclusión honesta no es, por tanto, «el algoritmo sustituye». Es: mira cada día lo que un humano solo puede mirar de vez en cuando, y no entiende nada de lo que un humano capta de un vistazo. El corredor que progresa es el que da a cada uno lo que sabe hacer.",
          ],
        },
      ],
    },
    "vfc-et-charge-voir-la-fatigue-arriver": {
      chapo:
        "Tres curvas y una medición matinal. Lo que dice cada una, lo que no dice, y por qué es su cruce — nunca un valor aislado — lo que permite aligerar antes de que algo se rompa.",
      blocs: [
        {
          h: "Las tres curvas: qué significan CTL, ATL y TSB",
          p: [
            "El modelo que usan la mayoría de plataformas de entrenamiento desciende de los trabajos de Eric Banister sobre la respuesta a la carga. Se resume en tres números, todos derivados de la misma serie de sesiones.",
            "La carga crónica, a menudo escrita CTL, es una media móvil larga — del orden de seis semanas. Es tu condición de fondo: sube despacio, baja despacio, y representa lo que tu cuerpo está acostumbrado a encajar.",
            "La carga aguda, ATL, es lo mismo sobre una ventana corta, del orden de la semana. Es tu fatiga reciente: sube rápido tras una sesión dura y baja rápido con el descanso.",
            "La frescura, TSB, es simplemente la diferencia entre ambas. Negativa, estás encajando más de lo habitual. Positiva, estás descansado — y eso es lo que se busca el día de la carrera, no durante la preparación.",
          ],
        },
        {
          h: "La variabilidad cardíaca: qué mide realmente",
          p: [
            "La variabilidad de la frecuencia cardíaca, o VFC, no mide la fatiga. Mide el intervalo entre latidos sucesivos, que refleja el equilibrio entre las dos ramas del sistema nervioso autónomo. Una VFC baja indica que tu organismo está movilizado; no dice por qué.",
            "Esa distinción lo cambia todo en la práctica. Una noche con alcohol, el inicio de un resfriado, una habitación demasiado caliente, el jet lag o un disgusto hacen bajar la VFC exactamente igual que un entrenamiento demasiado duro. La medición es cierta; la interpretación «estoy sobreentrenado» no.",
            "Segunda precaución: un valor aislado no vale nada. La VFC varía mucho de un día a otro en la misma persona. Lo que informa es la diferencia respecto a TU base — la media de tus últimos días — y la dirección de la tendencia. Buchheit insiste en ello: los indicadores derivados de la frecuencia cardíaca deben leerse en contexto, no aislados.",
          ],
        },
        {
          h: "Por qué hay que cruzar ambos",
          p: [
            "Por separado, las dos familias de indicadores se equivocan de forma previsible.",
            "La carga sola no sabe nada de tu vida. Ve que has corrido tres veces esta semana; ignora que has dormido cinco horas por noche. Seguirá prescribiendo como si todo fuera bien.",
            "La VFC sola no sabe nada de tu entrenamiento. Ve un indicador bajo; no puede distinguir una semana dura asumida — donde una frescura negativa es normal y deseada — de una deriva hacia el agotamiento.",
            "Cruzadas, se corrigen. Frescura negativa con VFC estable es carga aceptada: el plan continúa. Frescura negativa con VFC que cae varios días seguidos es una señal de alerta: se aligera. Una VFC baja con carga escasa probablemente no tiene nada que ver con correr.",
          ],
        },
        {
          h: "Qué hace Pacevo con ello, en concreto",
          p: [
            "Estos indicadores llegan desde tu reloj vía intervals.icu — sueño, VFC, frecuencia cardíaca en reposo, la carga de cada sesión. Con Premium, Pacevo los relee cada noche y después de tus entrenamientos, y reescribe el plan móvil de siete días cuando cambian.",
            "Aligerar no significa suprimir la semana. En la práctica, desplaza la sesión de calidad, acorta su parte intensa o sustituye una salida por un rodaje suave — el volumen se mueve poco, la intensidad mucho.",
            "Y el calendario escribe POR QUÉ. Es el punto que más cuenta en el uso diario: un plan que no se entiende se esquiva. Un plan que dice «tu variabilidad lleva tres días por debajo de tu base, la sesión de umbral pasa al sábado» se respeta.",
          ],
        },
        {
          h: "Lo que no hace",
          p: [
            "No predice una lesión. La progresión de la carga es un factor entre otros — la biomecánica, el terreno, el material, el historial de lesiones y el sueño también cuentan, y nada de eso cabe en tres curvas.",
            "No sustituye tu juicio. Un dolor que se instala, una molestia que cambia tu zancada, una fatiga que persiste pese a indicadores normales: son motivos para parar, diga lo que diga un panel. Un modelo siempre tiene razón sobre lo que mide y se equivoca sobre todo lo demás.",
          ],
        },
      ],
    },
    "quelle-application-coaching-running-2027-six-questions": {
      chapo:
        "Una comparativa escrita por el editor de una de las aplicaciones comparadas no vale gran cosa. Aquí van, en cambio, seis preguntas que hacerle a cualquiera de ellas, la nuestra incluida, con lo que dice la literatura cuando dice algo. Nuestras propias respuestas están al final, con sus límites.",
      avertissement:
        "Este artículo habla de dolor y de datos de salud sin dar consejo médico. Una aplicación de entrenamiento no es un profesional sanitario: un dolor que persiste se enseña a un médico o a un fisioterapeuta.",
      blocs: [
        {
          h: "1. ¿Cambia el plan cuando cambia tu semana?",
          p: [
            "Un plan fijado a doce semanas supone que harás cada sesión, en orden y descansado. Una semana real contiene una sesión perdida, una noche corta, un viaje.",
            "La pregunta es sencilla: ¿qué pasa con el resto del plan tras una sesión saltada? Si la respuesta es «nada», tienes un documento, no un entrenador.",
            "Se comprueba durante el periodo de prueba: sáltate una sesión y mira qué se mueve.",
          ],
        },
        {
          h: "2. ¿Llega la sesión a tu reloj?",
          p: [
            "«Compatible con tu reloj» abarca dos cosas muy distintas. O la aplicación LEE tus salidas a posteriori. O ENVÍA la sesión del día a tu muñeca, con sus tramos y sus objetivos.",
            "Solo lo segundo te evita memorizar unas series o sacar el móvil entre dos repeticiones. Pide la lista de marcas que reciben la sesión, no la de marcas «sincronizadas».",
          ],
        },
        {
          h: "3. ¿Con qué juzga tu intensidad?",
          p: [
            "Un equipo suizo dirigido por Rahel Gilgen-Ammann probó ocho relojes deportivos con GPS en tres tipos de zona (ciudad, bosque, pista de atletismo), caminando, corriendo y en bicicleta (JMIR mHealth and uHealth, 2020). Con todas las zonas y actividades juntas, el error absoluto medio de distancia va del 3,2 % al 6,1 % según el reloj, y las distancias son menos precisas en ciudad y en bosque que en la pista.",
            "Lo que sigue es nuestro razonamiento, no un resultado del estudio, que mide distancias y no ritmos: el ritmo que muestra la muñeca se calcula sobre unos pocos segundos, es decir, a partir de muy pocas posiciones. Una aplicación que califica tu sesión con el ritmo en bruto puede reprocharte, bajo los árboles, un desvío que no cometiste.",
            "Pregunta, pues, si la intensidad se juzga también con la frecuencia cardíaca, que no depende de ningún satélite.",
          ],
        },
        {
          h: "4. ¿Qué hace cuando falta el dato?",
          p: [
            "Sin test ni historial, ningún programa conoce tu velocidad aeróbica máxima ni tu frecuencia cardíaca máxima. La tentación es mostrar igualmente un valor «por defecto», porque una pantalla vacía tranquiliza menos que una cifra.",
            "Un valor inventado produce ritmos y zonas falsos, presentados con la misma seguridad que una medición. La respuesta correcta es menos halagadora: decir que falta el dato y proponer un test.",
          ],
        },
        {
          h: "5. ¿Qué regla de progresión aplica y qué hace con un dolor?",
          p: [
            "La regla más citada, no aumentar el volumen más de un 10 % por semana, se ha puesto a prueba en al menos un ensayo aleatorizado. Buist y sus colegas (2008) repartieron a 532 corredores principiantes, que preparaban una carrera de 6,7 km, entre un programa progresivo de 13 semanas construido sobre esa regla y un programa estándar de 8 semanas. Lesiones relacionadas con la carrera: 20,8 % en el primer grupo, 20,3 % en el segundo (P = 0,90).",
            "En esos principiantes, el programa construido sobre la regla del 10 % no redujo, por tanto, las lesiones frente al programa estándar. Una aplicación que presenta esa regla como una protección afirma más de lo que este ensayo encontró. Pregunta más bien cómo evita los saltos bruscos de carga.",
            "Y pregunta qué hace con un dolor declarado. Puede aligerar la semana y orientarte hacia un profesional sanitario. No debe emitir un diagnóstico.",
          ],
        },
        {
          h: "6. ¿Qué pasa con tus datos de salud?",
          p: [
            "Frecuencia cardíaca, sueño, peso, dolores: son datos de salud, que el derecho europeo protege con más rigor que los demás.",
            "Tres cosas se leen en la política de privacidad antes de crear una cuenta: dónde se aloja la base de datos, qué encargados del tratamiento reciben qué (en especial los proveedores de inteligencia artificial) y cómo hacer que se borren tus datos. Una política que no nombra a sus encargados no responde a la pregunta.",
          ],
        },
        {
          h: "Nuestras respuestas, con sus límites",
          p: [
            "Pacevo lo edita el autor de este artículo: lee lo que sigue como la respuesta de una parte interesada.",
            "El plan cubre siete días móviles y se recalcula a partir de tus sesiones reales, mediante reglas fijas y no mediante un modelo de lenguaje. El calendario muestra el razonamiento que lleva al plan: objetivo, última sesión, motivos de la descarga.",
            "Con Premium y durante el periodo de prueba, la sesión se envía a tu reloj: Garmin, COROS, Suunto, Wahoo, Amazfit o Huawei. El Apple Watch la recibe mediante una app de iPhone de terceros, Intervals Companion. Polar no recibe la sesión: tus salidas llegan a Pacevo y sigues tu sesión en la aplicación. Sobre la intensidad, nuestra respuesta es limitada: Pacevo relee, a través de intervals.icu, las trazas GPS registradas por tu reloj y no corrige ninguno de sus errores.",
            "No se muestra ninguna velocidad aeróbica máxima ni frecuencia cardíaca máxima por defecto como si fuera una medición: cuando falta el dato, la aplicación lo dice.",
            "Una zona dolorida declarada con 4 sobre 10 o más quita una sesión de calidad del presupuesto de la semana en curso. La aplicación no emite ningún diagnóstico.",
            "La base de datos está alojada en la Unión Europea, en Fráncfort. Los análisis redactados por inteligencia artificial transmiten datos de entrenamiento a Google (Gemini); la lista completa de encargados está en nuestra página de privacidad.",
            "Ahora, nuestros límites. Garmin y Polar se pueden conectar directamente a Pacevo; para los demás relojes, necesitas una cuenta de intervals.icu. Con Garmin o Polar conectados directamente, tus sesiones anteriores no llegan, y las siguientes llegan sin su traza GPS. Conectar Garmin directamente también detiene definitivamente los textos redactados por la IA. Si te importan tus trazas o esos textos, pasa por intervals.icu, tanto con Garmin como con Polar. El ciclocomputador Hammerhead también se conecta directamente, solo para tus salidas en bici: las de los últimos 30 días también llegan, pero tampoco con traza GPS. La sesión de fuerza no se envía a la muñeca. Y Pacevo no publica ninguna cifra de resultados, ni tasas de éxito ni minutos ganados: todavía no tiene ninguna medida.",
          ],
        },
        {
          h: "Lo que este artículo no hace",
          p: [
            "No clasifica las aplicaciones del mercado. Una clasificación llevada por uno de los clasificados no vale nada, y sus funciones cambian más rápido que un artículo.",
            "Las seis preguntas, en cambio, no caducan: házselas a cada una, durante su periodo de prueba, antes de pagar.",
          ],
        },
      ],
    },
  },
  pt: {
    "deficit-energetique-relatif-reds-coureur": {
      chapo:
        "O tema mais importante deste blogue, e o menos contado. Quando o que comes deixa de cobrir o que gastas, não é o desempenho que cai primeiro — é o osso, a hormona e a imunidade.",
      avertissement:
        "Este artigo descreve uma síndrome médica reconhecida. Não é uma ferramenta de diagnóstico nem substitui uma consulta. Se te reconheces em vários dos sinais descritos, fala com um médico ou um nutricionista do desporto — e se a relação com a alimentação for fonte de sofrimento, com um profissional de saúde mental.",
      blocs: [
        {
          h: "Do que estamos a falar",
          p: [
            "O Comité Olímpico Internacional publica desde 2014 um consenso sobre o que hoje chama REDs — Relative Energy Deficiency in Sport. A versão de 2023 é a referência atual, e é explícita: o problema não é o peso, é a DISPONIBILIDADE ENERGÉTICA.",
            "A disponibilidade energética é o que resta ao organismo para viver depois de pago o treino. Um corredor pode comer muito e estar em défice se treinar mais; outro pode comer pouco e estar bem se correr pouco. O número na balança nada diz sobre isso.",
            "É por isso que a síndrome atinge também homens, e atletas de peso perfeitamente comum. A imagem do corredor esquelético é uma imagem, não um critério.",
          ],
        },
        {
          h: "O que danifica, por esta ordem",
          p: [
            "O corpo não para de uma vez: desliga funções por ordem de prioridade, e o desempenho não é o primeiro a ser sacrificado. O consenso do COI descreve um comprometimento de múltiplos sistemas.",
            "O osso primeiro, e é o mais caro: a densidade mineral degrada-se e surgem as fraturas de fadiga. Fraturas de fadiga repetidas num corredor de resto sério devem levantar a questão do aporte, e não apenas a do volume.",
            "As hormonas a seguir. Na mulher, a amenorreia — a ausência de menstruação — é o sinal mais visível, e nunca é normal numa desportista. No homem, a queda de testosterona é mais silenciosa mas igualmente real.",
            "Depois a imunidade, o sono, o humor, a capacidade de recuperar. Nessa fase o atleta treina na mesma e progride cada vez menos — e a sua conclusão habitual é que não faz o suficiente.",
          ],
        },
        {
          h: "Os sinais que devem alertar",
          p: [
            "Estagnação ou regressão apesar do treino mantido. Lesões ósseas repetidas. Friorento de forma invulgar. Sono que se degrada sem causa. Libido em baixa. Na mulher, menstruações irregulares ou ausentes.",
            "Nenhum destes sinais prova o que quer que seja isoladamente — todos têm outras causas possíveis. É a sua ACUMULAÇÃO em alguém que treina muito e come pouco que deve levar a consultar.",
            "Uma armadilha frequente: a variabilidade cardíaca e a frequência cardíaca em repouso podem manter-se corretas durante muito tempo. Um relógio não deteta esta síndrome, e a ausência de alerta num painel não é luz verde.",
          ],
        },
        {
          h: "O caso particular da perda de peso desejada",
          p: [
            "Querer perder peso a correr é legítimo, e muitos fazem-no sem problema. O risco não vem da intenção mas do RITMO: é um défice demasiado grande, mantido demasiado tempo, ao mesmo tempo que a carga de treino sobe, que descamba em REDs.",
            "Daí duas regras simples. Um défice abre-se devagar, e nunca durante um bloco duro nem mesmo antes de uma prova. E existe um patamar abaixo do qual perder mais nada traz ao desempenho e custa saúde.",
          ],
        },
        {
          h: "O que o Pacevo faz deste tema",
          p: [
            "O modo perda de peso da app está construído sobre esta lógica e não sobre a mera velocidade de perda. O défice diário é limitado, a perda pretendida é balizada em percentagem de peso por semana, e o cálculo para num patamar — abaixo de um índice de massa corporal de 21 é imposta a manutenção.",
            "O acompanhamento do peso, o do dispêndio e o das proteínas estão separados do défice em si, para que alguém se possa pesar sem que isso desencadeie mecanicamente uma restrição.",
            "Nada disto substitui um profissional. O que o software pode fazer é recusar propor o que seria pouco razoável — e já é muito, porque o primeiro reflexo de um corredor frustrado é fazer mais e comer menos.",
          ],
        },
      ],
    },
    "renforcement-courir-plus-vite-sans-courir": {
      chapo:
        "É uma das ligações mais bem estabelecidas da literatura de resistência, e é a sessão que quase toda a gente salta. O que melhora, o que não melhora, e como é para um corredor.",
      blocs: [
        {
          h: "O que diz a revisão de referência",
          p: [
            "A revisão sistemática de Richard Blagrove publicada na Sports Med em 2018 examinou o efeito do treino de força sobre os determinantes fisiológicos do desempenho no meio-fundo e no fundo. A conclusão é nítida: o trabalho de força melhora a economia de corrida sem degradar o consumo máximo de oxigénio.",
            "A economia de corrida é o custo energético de um dado ritmo. Dois corredores com o mesmo VO2máx não fazem o mesmo tempo se um gastar menos para ir à mesma velocidade. É uma alavanca de desempenho por direito próprio, e mais acessível do que o VO2máx quando já se tem alguns anos de treino.",
            "Segundo efeito, menos visível: a força atua na tolerância às cargas repetidas. Quem encaixa melhor treina com mais regularidade, e a regularidade faz mais pela progressão do que qualquer sessão isolada.",
          ],
        },
        {
          h: "O que não é",
          p: [
            "Não é musculação estética, e o receio de «ganhar volume» não tem fundamento: as cargas pesadas com poucas repetições desenvolvem sobretudo o comando nervoso.",
            "Também não substitui correr. A força acrescenta-se a um plano de corrida, não o substitui — e muito menos substitui o trote leve.",
            "Por fim, não é garantia contra a lesão. A progressão da carga, o sono, o histórico e o terreno também contam. A força é um fator entre outros, apenas um dos mais fáceis de acrescentar.",
          ],
        },
        {
          h: "Como é em concreto",
          p: [
            "Uma ou duas sessões por semana bastam, e são curtas. O essencial cabe em poucos movimentos de cadeia posterior e apoios: agachamento, afundo, peso morto romeno, subida ao caixote e trabalho unilateral — correr é um exercício sobre uma perna de cada vez.",
            "Duas regras de colocação evitam a maioria dos problemas. Não colocar uma sessão de força pesada na véspera de uma sessão de qualidade. E colocá-la antes DEPOIS de uma corrida no dia do que antes, para não correr com as pernas já vazias.",
            "Em períodos de carga elevada a sessão mantém-se mas alivia. Suprimi-la por completo nas oito semanas mais duras é perder a adaptação exatamente quando ela mais protege.",
          ],
        },
        {
          h: "O caso do trail",
          p: [
            "Na descida, o músculo trava enquanto se alonga — um modo de contração particularmente traumático, e é ele que produz os quadríceps de madeira no dia seguinte.",
            "É um caso em que a força se especifica: trabalho excêntrico e, sobretudo, descidas no treino. Nenhum ginásio substitui ter descido, várias vezes, o que a prova te vai pedir para descer.",
          ],
        },
        {
          h: "Onde está na app",
          p: [
            "O Pacevo integra a força no programa em vez de a deixar de lado: o guia de reforço é acessível a partir do espaço de treino, e o contexto do treinador prevê uma a duas sessões por semana ao construir o plano.",
            "A sessão de força não é enviada para o relógio — o relógio recebe as sessões de corrida. É um limite da cadeia de sincronização, não um esquecimento.",
          ],
        },
      ],
    },
    "cycle-menstruel-et-entrainement-ce-que-dit-la-meta-analyse": {
      chapo:
        "Muitas apps vendem uma periodização assente no ciclo. A meta-análise de referência é bastante mais prudente do que esse discurso, e essa prudência é, em si, a informação mais útil.",
      avertissement:
        "Este artigo resume literatura científica geral. Menstruações ausentes, muito dolorosas ou muito abundantes não são um assunto de treino mas médico.",
      blocs: [
        {
          h: "O que a meta-análise encontrou",
          p: [
            "Kelly McNulty e a sua equipa publicaram em 2020 na Sports Med uma revisão sistemática com meta-análise sobre o efeito da fase do ciclo menstrual no desempenho em mulheres eumenorreicas — ou seja, com ciclo regular e sem contraceção hormonal.",
            "A conclusão tem duas partes, e a segunda pesa tanto como a primeira. Existe um efeito da fase do ciclo no desempenho, mas é de PEQUENA amplitude. E a qualidade dos estudos disponíveis é globalmente baixa, o que impõe prudência na interpretação.",
            "Sobretudo, a variabilidade entre pessoas é considerável. O que o ciclo faz a uma atleta não prevê o que faz a outra, e é por isso que uma regra geral do tipo «carregar na fase folicular, aliviar na lútea» falha muitas vezes.",
          ],
        },
        {
          h: "Porque uma periodização rígida falha",
          p: [
            "Uma periodização assente no calendário pressupõe duas coisas: que o teu ciclo é regular e que a tua resposta se parece com a média. Ambas as hipóteses são frágeis, e a segunda é contrariada pela variabilidade observada.",
            "Tem também um custo: prescindir por princípio de uma sessão de qualidade durante parte de cada mês retira uma parcela nada desprezável do trabalho intenso do ano. Com base num efeito que a literatura classifica de pequeno, é uma má troca.",
            "Acresce que muitas mulheres usam contraceção hormonal, o que muda o quadro — a meta-análise citada refere-se especificamente a mulheres sem contraceção hormonal, e uma revisão distinta debruçou-se sobre os contracetivos orais.",
          ],
        },
        {
          h: "O que funciona melhor: observar em vez de presumir",
          p: [
            "A abordagem defensável é individual. Regista, ciclo após ciclo, onde caem as sessões que correm mal, as sensações de pernas pesadas, o sono e o apetite. Ao fim de alguns meses aparece um padrão — ou não aparece, e isso também é uma resposta.",
            "Se aparecer, o ajuste faz-se sobre O TEU padrão, não sobre uma média populacional. E incide muitas vezes menos em anular uma sessão do que em deslocá-la quarenta e oito horas.",
            "Dois pontos práticos ficam fora do debate sobre desempenho e merecem tratamento próprio: o ferro, cujas necessidades aumentam com as perdas menstruais, e os sintomas dolorosos, que são um assunto médico e não um plano de treino.",
          ],
        },
        {
          h: "A ligação com os REDs",
          p: [
            "Um ponto não é uma nuance mas um alarme: a ausência de menstruação numa desportista nunca é normal. É um dos sinais mais visíveis do défice energético relativo descrito pelo consenso do COI.",
            "O atalho «treino muito, é por isso» é comum e falso. Um ciclo que desaparece é um sinal a levar a um médico, não uma adaptação ao treino.",
          ],
        },
        {
          h: "O que o Pacevo propõe, e o que não faz",
          p: [
            "A app permite ativar um acompanhamento do ciclo: a fase entra então no contexto do treinador tal como o sono, a variabilidade cardíaca ou a carga, e pesa na distribuição da intensidade.",
            "Está desativado por omissão, e é deliberado. É um dado de saúde íntimo, e nada justifica recolhê-lo de alguém que não o pediu explicitamente.",
            "O que a app não faz: decidir por ti que uma fase é má. Cruza a informação com o resto, e o calendário explica a sua decisão — o que te deixa a possibilidade de a contrariar, e é esse o objetivo.",
          ],
        },
      ],
    },
    "ravitaillement-marathon-quoi-quand-combien": {
      chapo:
        "As recomendações de hidratos durante o esforço são objeto de um consenso bastante estável na literatura. Eis o que diz, de onde vêm os números, e porque o ponto mais importante não é a quantidade mas o treino do teu intestino.",
      avertissement:
        "Este artigo resume recomendações gerais provenientes de publicações científicas. Não substitui o parecer de um médico ou de um nutricionista, em particular em caso de perturbação digestiva, diabetes, gravidez ou tratamento em curso.",
      blocs: [
        {
          h: "Porque o tema existe",
          p: [
            "O corpo armazena uma quantidade limitada de glicogénio — no fígado e nos músculos. Num esforço de resistência prolongado, essa reserva torna-se o fator limitante muito antes dos próprios músculos. É a causa fisiológica daquilo a que os corredores chamam o muro.",
            "Ingerir hidratos durante o esforço não serve para «ter energia» num sentido vago: serve para poupar uma reserva que não se pode aumentar no dia da prova.",
          ],
        },
        {
          h: "Quanto: o que diz o consenso",
          p: [
            "A síntese de Asker Jeukendrup publicada na Sports Med em 2014 propõe uma escala consoante a duração do esforço, em vez de um número único. Cerca de 30 a 60 gramas de hidratos por hora para um esforço de uma a duas horas e meia; até cerca de 90 gramas por hora acima disso, mas com uma condição precisa, desenvolvida logo abaixo.",
            "A tomada de posição conjunta do American College of Sports Medicine sobre nutrição e desempenho, publicada em 2016, vai no mesmo sentido e situa estes aportes na alimentação geral do atleta.",
            "Estes intervalos são amplos de propósito. O peso, o ritmo, o calor e a tolerância individual deslocam o cursor, e a diferença entre dois corredores do mesmo nível é considerável.",
          ],
        },
        {
          h: "A condição que toda a gente esquece: dois açúcares, não um",
          p: [
            "A glicose atravessa a parede intestinal por um transportador que satura — é isso que limita a absorção por volta dos 60 gramas por hora. A frutose usa um transportador diferente, que não satura ao mesmo tempo.",
            "É por isso que os aportes elevados assentam numa mistura de glicose e frutose. Procurar 90 gramas por hora só com glicose não os fará passar: o excedente fica no intestino, e é aí que nascem os problemas digestivos que arruínam um final de prova.",
            "Em concreto, isto significa ler o rótulo. Um produto que anuncia uma proporção de dois para um entre glicose e frutose foi concebido para isso; outro não.",
          ],
        },
        {
          h: "Quando: a prova começa antes da partida",
          p: [
            "Nos dias anteriores, o objetivo é partir com as reservas cheias, o que passa por uma alimentação rica em hidratos e um volume de treino reduzido — o afinamento conta aqui tanto como o prato.",
            "De manhã, uma refeição digerível algumas horas antes da partida, feita do que já testaste. Não é o dia para estrear um pão novo.",
            "Durante, a regra mais útil é começar cedo e fracionar. Esperar até ter fome já é tarde: o esvaziamento gástrico leva tempo, e recuperar numa única toma maciça é exatamente o que o intestino recusa.",
          ],
        },
        {
          h: "Beber: à sede, e pensar no sódio",
          p: [
            "A recomendação de inundar o organismo foi abandonada. Beber à sede continua a ser a referência mais segura para a maioria, e beber demasiada água pura num esforço longo expõe a um perigo real — a hiponatremia, uma diluição do sódio sanguíneo.",
            "Com calor forte ou quando transpiras muito, o aporte de sódio conta tanto como o volume de bebida. A maioria das bebidas desportivas contém-no; a água simples não.",
          ],
        },
        {
          h: "O ponto mais importante: treinar o intestino",
          p: [
            "O intestino adapta-se ao que lhe é pedido com regularidade. Um corredor que nunca se alimenta no treino e absorve 90 gramas por hora no dia da prova expõe o estômago a uma carga inédita no pior momento.",
            "A consequência prática é simples, e a que menos se segue: as tiradas longas são o lugar onde se testa o abastecimento. Mesmos produtos, mesmas quantidades, mesmos intervalos que no dia da prova. O plano de nutrição ensaia-se no treino, exatamente como o ritmo.",
          ],
        },
        {
          h: "Depois",
          p: [
            "A reposição do glicogénio é mais rápida nas horas seguintes ao esforço, o que importa quando se encadeiam provas, muito menos quando a seguinte é daqui a três semanas.",
            "Para uma prova objetivo, o verdadeiro tema do depois não é a janela metabólica: é deixar a carga descer antes de recomeçar.",
          ],
        },
      ],
    },
    "chaussure-de-trail-ce-qui-compte-avant-la-marque": {
      chapo:
        "Este artigo anunciava uma «comparação segundo a tua passada»: teria sido preciso pontuar modelos concretos, com critérios que não medimos, e a classificação estaria desatualizada à saída da coleção seguinte. Eis, em vez disso, os quatro parâmetros que decidem mesmo, e o que a literatura diz de cada um.",
      blocs: [
        {
          h: "O peso, o único parâmetro com uma ligação claramente estabelecida",
          p: [
            "É o ponto em que os dados são mais nítidos. Os trabalhos de Wouter Hoogkamer e da sua equipa mostraram que uma alteração da economia de corrida se traduz diretamente em desempenho na distância — e a massa aos pés é uma das alavancas mais simples dessa economia.",
            "Na prática: uma sapatilha mais pesada protege mais mas custa a cada passada, e o custo paga-se tanto mais quanto mais longa for a prova. É um compromisso, não uma regra — em terreno partido, a proteção pode valer o seu peso.",
          ],
        },
        {
          h: "O drop: muito discurso, poucas provas",
          p: [
            "O drop é a diferença de altura entre calcanhar e antepé. É o argumento de marketing mais difundido, e um dos mais fracos.",
            "O ensaio de Laurent Malisoux publicado no American Journal of Sports Medicine comparou sapatilhas de drops diferentes em corredores amadores: não evidenciou um efeito do drop no risco de lesão no conjunto do grupo. Por outras palavras, não existe um drop «correto» aplicável a toda a gente.",
            "A consequência prática é libertadora: escolhe o drop a que estás habituado, e se quiseres mudar, fá-lo progressivamente — é a transição brusca que cria problema, não o valor em si.",
          ],
        },
        {
          h: "Os pitons: é o terreno que decide",
          p: [
            "Pitons profundos e espaçados mordem a lama e libertam a terra; são desconfortáveis e gastam-se depressa no seco e na pedra. Pitons baixos agarram a rocha e rolam bem nos troços corríveis; escorregam assim que fica escorregadio.",
            "Não existe, pois, melhor sola, apenas melhor sola para O TEU terreno habitual. Quem corre em floresta argilosa e quem corre em calcário seco não têm a mesma necessidade, e nenhum teste genérico o dirá por eles.",
          ],
        },
        {
          h: "O amortecimento e a proteção: uma questão de duração",
          p: [
            "Quanto mais longo é o esforço, mais os impactos se acumulam e mais o amortecimento conta. Num formato curto e rápido, uma sapatilha baixa e precisa dá melhor retorno do terreno.",
            "A placa de proteção não se julga pelo conforto mas pelas pedras: em terreno pedregoso, a sua ausência paga-se no fim da prova, quando a planta do pé deixa de perdoar.",
          ],
        },
        {
          h: "O que conta mais do que tudo o resto: a forma",
          p: [
            "A melhor sapatilha no papel é inútil se não servir ao teu pé. A largura do antepé, a fixação do calcanhar e o volume variam enormemente de marca para marca — muitas vezes mais do que os parâmetros técnicos de que toda a gente fala.",
            "O pé incha num esforço longo: experimentar ao fim do dia, com as meias de prova, e deixar folga à frente. Uma sapatilha perfeitamente ajustada na loja é uma sapatilha pequena ao quilómetro 40.",
          ],
        },
        {
          h: "A conclusão honesta",
          p: [
            "Nenhuma classificação te pode dizer que modelo levar, porque os dois parâmetros decisivos — o teu terreno e o teu pé — não constam de nenhum teste.",
            "O que se pode fazer, isso sim, é acompanhar o desgaste. O Pacevo regista a quilometragem por par: é um facto medido, não uma opinião, e vale mais do que uma intuição para decidir quando um par chegou ao fim.",
          ],
        },
      ],
    },
    "choisir-son-premier-ultra-ce-qui-distingue-les-epreuves": {
      chapo:
        "Este artigo chamava-se «os trails franceses a não perder em 2026»: uma lista datada que estaria errada dentro de seis meses. Eis, em vez disso, os critérios que decidem se uma prova te serve — e esses não ficam desatualizados.",
      blocs: [
        {
          h: "A distância é o pior critério",
          p: [
            "Duas provas de 80 km quase nada têm em comum se uma tiver 1 500 m de desnível positivo e a outra 5 000. O desnível decide o tempo em pé, a parte de marcha, a exigência das descidas — e é a descida, não a subida, que destrói os quadríceps.",
            "Uma referência mais útil do que a distância isolada é a relação entre desnível e quilómetros. A partir de certa inclinação média já não se corre verdadeiramente: caminha-se depressa a subir e encaixa-se a descer. Nem melhor nem pior, mas exige outra preparação.",
            "Segunda referência: o tempo limite previsto pela organização. Diz a que público se dirige a prova muito melhor do que o número de quilómetros.",
          ],
        },
        {
          h: "As barreiras horárias, a restrição que se descobre tarde",
          p: [
            "A maioria dos ultras impõe horas de passagem em pontos intermédios. Ser travado num abastecimento por dez minutos de atraso é o insucesso mais frequente — e o mais evitável.",
            "Leem-se antes da inscrição, não na véspera. Compara-as com o teu ritmo real em montanha, não com o teu ritmo em estrada: a diferença é considerável, e é aí que as projeções otimistas se desfazem.",
          ],
        },
        {
          h: "A noite muda tudo",
          p: [
            "Assim que uma prova entra pela noite torna-se um exercício diferente: vigilância degradada, terreno menos legível, frio, e uma gestão do sono que não existe num formato curto.",
            "Um primeiro ultra que termina antes da noite é uma progressão mais razoável do que um formato noturno à mesma distância. Se a noite é inevitável, ensaia-se no treino — pelo menos uma tirada longa com frontal.",
          ],
        },
        {
          h: "Autonomia e abastecimentos",
          p: [
            "Algumas provas abastecem com frequência e fartura; outras impõem longa autonomia entre dois pontos, por vezes de água. O material obrigatório decorre daí, e pesa.",
            "Essa informação está no regulamento. Lê-la é também antecipar o que vais transportar — e portanto o que deves ter testado em tirada longa.",
          ],
        },
        {
          h: "Os sistemas de qualificação",
          p: [
            "Várias grandes provas não aceitam inscrição direta. O circuito UTMB, por exemplo, usa um índice de desempenho calculado sobre os resultados dos corredores, e pedras de qualificação obtidas em provas certificadas para entrar no sorteio de certas provas.",
            "São dispositivos oficiais cujas modalidades evoluem de ano para ano. A única fonte que faz fé é o site do organizador: consultá-lo antes de montar um calendário de época evita descobrir em janeiro que era preciso ter começado no ano anterior.",
          ],
        },
        {
          h: "Como usar isto em concreto",
          p: [
            "O calendário do Pacevo reúne as provas futuras com a sua distância, data e ligação de inscrição. Escolher uma prova como objetivo alinha a preparação pela sua data.",
            "Mas a app não lê os regulamentos por ti. O desnível, as barreiras horárias, a autonomia e as qualificações verificam-se no site do organizador — é ele que se compromete, não nós.",
          ],
        },
      ],
    },
    "coach-vocal-en-course-ce-que-ca-change": {
      chapo:
        "O verdadeiro problema de uma prova não é a velocidade: é a gestão do ritmo. O que muda uma voz no ouvido, o que ela não pode saber, e porque serve sobretudo quando estás cansado.",
      blocs: [
        {
          h: "O problema que resolve",
          p: [
            "Chester Abbiss e Paul Laursen descreveram as estratégias de ritmo adotadas em competição e como pesam no resultado. A conclusão geral dessa literatura é constante: a repartição do esforço conta, e partir depressa demais é o erro mais caro.",
            "O problema é que um corredor percebe mal o seu ritmo, e cada vez pior à medida que se cansa. A sensação de esforço aumenta enquanto a velocidade baixa — ou seja, no momento exato em que abrandas, tens a impressão de acelerar.",
          ],
        },
        {
          h: "O que um ecrã não resolve",
          p: [
            "Um relógio já mostra o ritmo. Mas lê-lo exige baixar os olhos, focar e sobretudo comparar mentalmente esse número com um objetivo que guardas na cabeça — três operações que se tornam caras ao quilómetro 30.",
            "Pior ainda: o ritmo instantâneo oscila muito, sobretudo na cidade ou sob copado, onde o sinal de satélite se degrada. Quem corrige a cada oscilação faz uma prova em acordeão, mais cansativa do que um ritmo regular.",
          ],
        },
        {
          h: "O que o Ghost Runner anuncia",
          p: [
            "Na partida, uma voz lembra-te o tempo que queres fazer e o ritmo a manter. Depois, a cada quilómetro, diz-te se estás no objetivo, com avanço ou com atraso, e de quantos segundos.",
            "É esse desvio que ajuda a decidir. «5:12» ainda exige um cálculo; «vinte segundos de atraso» percebe-se logo, mesmo com cansaço. O tempo de chegada estimado aparece no ecrã do telemóvel: a voz não o diz.",
            "E porque é áudio, não exige olhar para o lado nem partir a passada.",
          ],
        },
        {
          h: "Os seus limites, e são reais",
          p: [
            "Não conhece o terreno. Um troço a subir abranda legitimamente o ritmo; o anúncio de um desvio não é aí um sinal para acelerar, a não ser que queiras queimar as pernas numa subida.",
            "Também não conhece as tuas pernas. Compara uma velocidade com um objetivo; não sabe se o teu quadríceps puxa há dez minutos. O objetivo fixado à partida pode tornar-se o objetivo errado a meio da prova, e isso decides tu.",
            "Por fim, correr com auricular pressupõe continuar a ouvir o que te rodeia. Em estrada aberta, um só ouvido — e em algumas provas os auriculares são proibidos pelo regulamento.",
          ],
        },
        {
          h: "Quando serve mais",
          p: [
            "Em esforços longos a ritmo alvo, onde a deriva é lenta e portanto invisível por dentro. Numa primeira tentativa a um tempo dado, quando ainda não tens a sensação calibrada. E no treino, para aprender como é realmente o ritmo alvo.",
            "Em séries curtas, pelo contrário, não acrescenta nada: os esforços são demasiado breves para que um anúncio ao quilómetro chegue a existir.",
          ],
        },
      ],
    },
    "semi-en-moins-de-1h45-construire-le-plan": {
      chapo:
        "1h45 numa meia maratona é sustentar 4:59 por quilómetro durante 21,1 km. Eis de onde vem cada sessão de uma preparação com esse objetivo, e porque o essencial do trabalho se faz a um ritmo bem mais lento.",
      blocs: [
        {
          h: "O que o tempo exige, em aritmética",
          p: [
            "105 minutos para 21,0975 km dão 4:59 por quilómetro, pouco mais de 12 km/h. Não é uma opinião, é uma divisão — e é o único número deste artigo que descreve um desempenho.",
            "A dificuldade não é atingir esse ritmo: muitos corredores sustentam-no em 5 km. É sustentá-lo uma hora e quarenta e cinco, o que é um problema de resistência muito mais do que de velocidade.",
          ],
        },
        {
          h: "Porque a maioria do volume se corre devagar",
          p: [
            "É a parte mais contraintuitiva da preparação, e a que mais se salta. Stephen Seiler descreveu o que fazem realmente os atletas de resistência de alto nível: a grande maioria do seu volume situa-se em baixa intensidade, e apenas uma pequena fração em intensidade elevada. A chamada distribuição polarizada.",
            "A intuição diz o contrário: se quero correr rápido, corro rápido. O problema é que a intensidade custa recuperação. Correr todas as saídas a ritmo medianamente duro produz um corredor permanentemente meio cansado, que nunca recupera o suficiente para fazer uma verdadeira sessão de qualidade.",
            "Na prática, a resistência de base tem de ser francamente fácil: um ritmo em que consigas falar por frases inteiras. Se tens de interromper para respirar, vais depressa demais.",
          ],
        },
        {
          h: "A sessão de limiar, o coração do dispositivo",
          p: [
            "O limiar é o ritmo que se consegue sustentar cerca de uma hora em prova. Para uma meia em 1h45, é logicamente um pouco mais rápido do que o próprio ritmo de prova.",
            "Trabalha-se por blocos — frações longas, de vários minutos, com recuperações curtas — em vez de contínuo, o que permite acumular tempo nessa intensidade sem que a sessão se torne ingerível.",
            "O trabalho em intensidade mais elevada também tem lugar. Os trabalhos de Jan Helgerud comparando formatos de treino mostraram que os intervalos de alta intensidade melhoram o consumo máximo de oxigénio mais do que um trabalho contínuo moderado. Mas é um tempero, não o prato.",
          ],
        },
        {
          h: "A tirada longa",
          p: [
            "Constrói o que as sessões rápidas não constroem: a capacidade de aguentar. Corre-se em resistência, e a sua duração conta mais do que a distância — é o tempo em pé que produz a adaptação.",
            "Uma variante útil no fim da preparação é terminar uma parte ao ritmo alvo. Ensina a encontrar esse ritmo com as pernas já cansadas, que é exatamente a situação do quilómetro 15.",
          ],
        },
        {
          h: "O afinamento",
          p: [
            "As últimas semanas reduzem o volume mantendo toques de intensidade. O objetivo é chegar com frescura positiva: a carga recente desce, a condição de fundo mantém-se.",
            "O erro clássico é querer recuperar o atraso. Uma sessão dura a dez dias da partida não recupera nada — só degrada a frescura que se acabou de construir.",
          ],
        },
        {
          h: "O que mexe no plano pelo caminho",
          p: [
            "Um plano escrito oito semanas antes pressupõe que essas oito semanas decorrerão como previsto. Nunca decorrem: uma semana dura de trabalho, uma constipação, uma noite em claro, um calor inesperado.",
            "É aí que a releitura diária dos indicadores ganha sentido. No Pacevo, a sessão de qualidade desloca-se ou alivia-se quando a frescura e a variabilidade cardíaca o dizem, e o calendário explica a decisão. O volume da semana mexe pouco; a sua repartição, muito.",
          ],
        },
      ],
    },
    "body-battery-basse-faut-il-courir": {
      chapo:
        "Um indicador no mínimo de manhã não é luz verde nem vermelha: é uma pergunta. Eis os três elementos que permitem respondê-la, e o único caso em que a resposta é não sem discussão.",
      avertissement:
        "Este artigo fala de treino, não de medicina. Uma fadiga que persiste várias semanas, uma dor, uma falta de ar invulgar ou uma frequência cardíaca em repouso duradouramente elevada são motivos de consulta médica, sejam quais forem os números de um relógio.",
      blocs: [
        {
          h: "O que o indicador mede — e o que não mede",
          p: [
            "Body Battery é um indicador proprietário da Garmin. Não é uma medição direta: é um compósito, calculado a partir da variabilidade cardíaca, do nível de stress estimado, da atividade e do sono. Outras marcas propõem equivalentes com outros nomes, construídos de forma diferente.",
            "A consequência é importante: um valor destes não mede a tua fadiga muscular. Reflete o estado do teu sistema nervoso autónomo tal como um algoritmo o deduz de sensores no pulso. As tuas pernas não têm nada a ver.",
            "Por isso pode estar baixo quando te sentes bem, e correto quando tens dores musculares. As duas situações são normais e nenhuma é um erro do relógio.",
          ],
        },
        {
          h: "Primeira pergunta: é um dia ou uma tendência?",
          p: [
            "Um valor isolado não diz quase nada. Estes indicadores variam muito de um dia para o outro na mesma pessoa, e Martin Buchheit lembra que as medidas derivadas da frequência cardíaca se leem no contexto e como tendência, nunca isoladas.",
            "Uma manhã baixa depois de uma noite tardia ou de uma sessão dura na véspera é esperada — é até sinal de que a medição funciona. Três ou quatro manhãs baixas seguidas sem nada que o justifique é outra mensagem.",
          ],
        },
        {
          h: "Segunda pergunta: porque está baixo?",
          p: [
            "O algoritmo não conhece a causa. Falta de sono, o início de uma infeção, o álcool, um quarto demasiado quente, o jet lag, uma semana dura no trabalho: tudo produz o mesmo número baixo.",
            "O sono merece lugar à parte. A revisão de Hugh Fullagar sobre o tema mostra que a privação de sono afeta o desempenho no exercício e as funções cognitivas — e correr cansado degrada também a vigilância, o que conta num trilho técnico ou na cidade.",
            "Se a causa é identificável e pontual, tem tratamento: dormir. Se não é, ou se parece o início de uma doença, a sessão não é a prioridade.",
          ],
        },
        {
          h: "Terceira pergunta: que sessão estava prevista?",
          p: [
            "É a pergunta que se esquece, e a mais útil. «Devo correr?» não tem resposta geral; «devo fazer ESTA sessão?» tem.",
            "Um trote fácil de quarenta minutos quase nada exige ao sistema nervoso, e muitos corredores sentem-se melhor depois do que antes. Uma sessão de limiar ou de VO2máx, pelo contrário, exige estar em condições de a encaixar — fazê-la num organismo já mobilizado produz uma sessão medíocre E uma recuperação alongada.",
            "A boa decisão raramente é binária. Quase sempre consiste em manter a saída e mudar a intensidade, ou deslocar a qualidade dois dias.",
          ],
        },
        {
          h: "O único caso em que é não",
          p: [
            "Febre, dores musculares difusas, garganta inflamada, gânglios: não se corre, seja qual for o indicador. Não é uma questão de desempenho mas de risco — um esforço intenso durante uma infeção não é inócuo.",
            "Fora dessa situação, um indicador baixo é um convite a aliviar, não uma proibição. E se a dúvida persistir vários dias, quem decide é um médico, não um relógio.",
          ],
        },
        {
          h: "O que o Pacevo faz com isso",
          p: [
            "Estes valores chegam via intervals.icu e entram no cálculo do plano móvel. Quando caem em tendência, a sessão de qualidade é aliviada ou adiada, e o calendário escreve porquê.",
            "Mas a app só tem acesso ao que passa por um sensor. Não sabe que estás a incubar alguma coisa, nem que a semana foi dura no trabalho. Nesse ponto, o teu juízo vem antes do dela.",
          ],
        },
      ],
    },
    "ia-coach-ce-quun-humain-ne-fait-pas": {
      chapo:
        "Costuma opor-se o algoritmo ao treinador como se fosse preciso escolher. A verdadeira linha divisória não é a inteligência: é a frequência com que cada um olha. Eis o que cada um vê — e o que nenhum dos dois vê.",
      blocs: [
        {
          h: "O que um treinador faz e nenhum programa substitui",
          p: [
            "Um treinador lê um rosto. Percebe numa frase que a separação, a mudança de casa ou a noite mal dormida pesam mais do que a carga de treino. Sabe que um atleta que diz «estou bem» no fim de uma sessão de limiar mente uma vez em cada duas, e sabe qual das duas.",
            "Tem também uma visão longa. Decide que uma época será sacrificada pela seguinte, que um objetivo é prematuro, que este conta porque te importa — e que um atleta motivado encaixa o que um resignado recusa. Nada disso se deduz de uma série de medições.",
            "Por fim, ajusta em direto. Uma subida mais dura do que o previsto, um grupo que parte demasiado rápido, um gémeo que puxa ao terceiro quilómetro: muda a sessão no momento, com o que vê.",
          ],
        },
        {
          h: "O que um programa faz e nenhum treinador consegue",
          p: [
            "Olha todas as noites. Não à segunda-feira ao telefone: todas as noites, e depois de cada sessão. É a única diferença que conta mesmo, e é estrutural — quem acompanha trinta atletas não pode reler trinta curvas de sono todas as manhãs, por melhor que seja.",
            "Não se cansa e não tem ego. Não sobrevaloriza a sessão que ele próprio prescreveu, não se lembra melhor do último bom treino do que dos três medianos, e não tem orgulho a defender quando os dados contradizem o plano.",
            "Calcula sobre janelas que nenhuma memória sustenta. A carga crónica constrói-se ao longo de semanas; a relação entre carga recente e carga de fundo lê-se num mês móvel. São médias móveis: calculam-se, não se intuem.",
          ],
        },
        {
          h: "A linha divisória: a frequência, não a inteligência",
          p: [
            "Um treinador observa por episódios — uma sessão, uma chamada, uma mensagem. Um programa observa em contínuo, mas só vê o que é medido. O primeiro tem contexto e poucos pontos de medida; o segundo, muitos pontos de medida e nenhum contexto.",
            "É por isso que a oposição está mal colocada. A pergunta não é «quem decide melhor» mas «quem vê o quê, e com que frequência». Um plano que só se mexe uma vez por semana ignora, por construção, o que aconteceu na terça à noite.",
          ],
        },
        {
          h: "O que muda numa semana real",
          p: [
            "Tomemos uma semana comum. Terça, sessão de limiar como previsto. Quarta, noite curta e variabilidade cardíaca claramente abaixo do normal. Quinta, estava marcada uma sessão de qualidade.",
            "Sem releitura diária, a quinta mantém-se: foi escrita no domingo. Com releitura diária, é aliviada e a qualidade passa para sábado, quando os indicadores voltaram. O volume da semana quase não muda; a sua repartição sim — e é ela que decide o desgaste.",
            "Esta lógica — pilotar a progressão da carga em vez da sua quantidade bruta — está no centro do trabalho de Tim Gabbett sobre o paradoxo entre treino e lesão: são muitas vezes as subidas rápidas de carga, mais do que a carga elevada em si, que expõem o atleta.",
          ],
        },
        {
          h: "O limite, e é preciso dizê-lo",
          p: [
            "Um programa decide a partir do que mede. O que não mede não existe para ele: uma dor que começa, um luto, uma carga mental no trabalho, um ténis no fim de vida. Nunca os verá, e nenhuma versão futura os verá enquanto não passarem por um sensor.",
            "Os próprios indicadores pedem prudência. Martin Buchheit mostrou que as medidas derivadas da frequência cardíaca não contam todas a mesma história consoante o contexto, o momento e o tipo de esforço: um valor isolado não significa nada, é a tendência que informa.",
            "A conclusão honesta não é, portanto, «o algoritmo substitui». É: olha todos os dias para o que um humano só consegue olhar de vez em quando, e não percebe nada do que um humano capta num relance. Quem progride é quem dá a cada um aquilo que sabe fazer.",
          ],
        },
      ],
    },
    "vfc-et-charge-voir-la-fatigue-arriver": {
      chapo:
        "Três curvas e uma medição de manhã. O que cada uma diz, o que não diz, e porque é o seu cruzamento — nunca um valor isolado — que permite aliviar antes que algo parta.",
      blocs: [
        {
          h: "As três curvas: o que significam CTL, ATL e TSB",
          p: [
            "O modelo usado pela maioria das plataformas de treino descende dos trabalhos de Eric Banister sobre a resposta à carga. Resume-se a três números, todos derivados da mesma série de sessões.",
            "A carga crónica, muitas vezes escrita CTL, é uma média móvel longa — da ordem das seis semanas. É a tua condição de fundo: sobe devagar, desce devagar, e representa o que o teu corpo está habituado a encaixar.",
            "A carga aguda, ATL, é o mesmo numa janela curta, da ordem da semana. É a tua fadiga recente: sobe depressa depois de uma sessão dura e desce depressa em repouso.",
            "A frescura, TSB, é simplesmente a diferença entre as duas. Negativa, estás a encaixar mais do que o habitual. Positiva, estás descansado — e é isso que se procura no dia da prova, não durante a preparação.",
          ],
        },
        {
          h: "A variabilidade cardíaca: o que mede realmente",
          p: [
            "A variabilidade da frequência cardíaca, ou VFC, não mede a fadiga. Mede o intervalo entre batimentos sucessivos, que reflete o equilíbrio entre os dois ramos do sistema nervoso autónomo. Uma VFC baixa sinaliza que o organismo está mobilizado; não diz porquê.",
            "Essa distinção muda tudo na prática. Uma noite com álcool, o início de uma constipação, um quarto demasiado quente, o jet lag ou um aborrecimento fazem baixar a VFC exatamente como um treino demasiado duro. A medição é verdadeira; a interpretação «estou sobretreinado» não é.",
            "Segunda precaução: um valor isolado não vale nada. A VFC varia muito de um dia para o outro na mesma pessoa. O que informa é o desvio à TUA base — a média dos teus últimos dias — e a direção da tendência. Buchheit insiste nisso: os indicadores derivados da frequência cardíaca leem-se em contexto, não isolados.",
          ],
        },
        {
          h: "Porque é preciso cruzar os dois",
          p: [
            "Tomadas em separado, as duas famílias de indicadores enganam-se de forma previsível.",
            "A carga sozinha não sabe nada da tua vida. Vê que correste três vezes esta semana; ignora que dormiste cinco horas por noite. Continuará a prescrever como se estivesse tudo bem.",
            "A VFC sozinha não sabe nada do teu treino. Vê um indicador baixo; não distingue uma semana dura assumida — em que uma frescura negativa é normal e desejada — de uma deriva para o esgotamento.",
            "Cruzadas, corrigem-se. Frescura negativa com VFC estável é carga aceite: o plano continua. Frescura negativa com VFC a cair vários dias seguidos é um sinal de alerta: alivia-se. Uma VFC baixa com carga fraca provavelmente nada tem a ver com correr.",
          ],
        },
        {
          h: "O que o Pacevo faz com isso, em concreto",
          p: [
            "Estes indicadores chegam do teu relógio via intervals.icu — sono, VFC, frequência cardíaca em repouso, a carga de cada sessão. Com o Premium, o Pacevo relê-os todas as noites e depois dos teus treinos, e reescreve o plano móvel dos sete dias seguintes quando mudam.",
            "Aliviar não é suprimir a semana. Na prática, desloca a sessão de qualidade, encurta a sua parte intensa, ou substitui uma saída por um trote leve — o volume mexe pouco, a intensidade mexe muito.",
            "E o calendário escreve PORQUÊ. É o ponto que mais conta no dia a dia: um plano que não se percebe, contorna-se. Um plano que diz «a tua variabilidade está abaixo da tua base há três dias, a sessão de limiar passa para sábado» cumpre-se.",
          ],
        },
        {
          h: "O que não faz",
          p: [
            "Não prevê uma lesão. A progressão da carga é um fator entre outros — a biomecânica, o terreno, o material, o histórico de lesões e o sono também contam, e nada disso cabe em três curvas.",
            "Não substitui o teu juízo. Uma dor que se instala, um incómodo que altera a tua passada, uma fadiga que persiste apesar de indicadores normais: são motivos para parar, diga o que disser um painel. Um modelo tem sempre razão sobre o que mede e engana-se sobre tudo o resto.",
          ],
        },
      ],
    },
    "quelle-application-coaching-running-2027-six-questions": {
      chapo:
        "Um comparativo escrito pelo editor de uma das aplicações comparadas não vale grande coisa. Ficam antes seis perguntas a fazer a qualquer uma delas, a nossa incluída, com o que a literatura diz quando diz alguma coisa. As nossas próprias respostas estão no fim, com os seus limites.",
      avertissement:
        "Este artigo fala de dor e de dados de saúde sem dar aconselhamento médico. Uma aplicação de treino não é um profissional de saúde: uma dor que persiste mostra-se a um médico ou a um fisioterapeuta.",
      blocs: [
        {
          h: "1. O plano muda quando a tua semana muda?",
          p: [
            "Um plano fixado para doze semanas pressupõe que farás cada treino, por ordem e descansado. Uma semana real tem um treino falhado, uma noite curta, uma viagem.",
            "A pergunta é simples: o que acontece ao resto do plano depois de um treino saltado? Se a resposta for «nada», tens um documento, não um treinador.",
            "Verifica-se durante o período de experiência: salta um treino e vê o que se mexe.",
          ],
        },
        {
          h: "2. O treino chega ao teu relógio?",
          p: [
            "«Compatível com o teu relógio» abrange duas coisas muito diferentes. Ou a aplicação LÊ as tuas saídas depois de feitas. Ou ENVIA o treino do dia para o teu pulso, com os seus blocos e alvos.",
            "Só a segunda te poupa a decorar umas séries ou a tirar o telemóvel entre duas repetições. Pede a lista das marcas que recebem o treino, não a das marcas «sincronizadas».",
          ],
        },
        {
          h: "3. Com base em quê avalia a tua intensidade?",
          p: [
            "Uma equipa suíça liderada por Rahel Gilgen-Ammann testou oito relógios desportivos com GPS em três tipos de zona (cidade, floresta, pista de atletismo), a andar, a correr e de bicicleta (JMIR mHealth and uHealth, 2020). Com todas as zonas e atividades juntas, o erro absoluto médio de distância vai de 3,2 % a 6,1 % consoante o relógio, e as distâncias são menos precisas em cidade e em floresta do que na pista.",
            "O que se segue é o nosso raciocínio, não um resultado do estudo, que mede distâncias e não ritmos: o ritmo mostrado no pulso é calculado sobre poucos segundos, ou seja, a partir de muito poucas posições. Uma aplicação que avalia o teu treino pelo ritmo em bruto pode censurar-te, debaixo das árvores, um desvio que não cometeste.",
            "Pergunta, por isso, se a intensidade é também avaliada pela frequência cardíaca, que não depende de nenhum satélite.",
          ],
        },
        {
          h: "4. O que faz quando o dado falta?",
          p: [
            "Sem teste nem histórico, nenhum programa conhece a tua velocidade aeróbia máxima nem a tua frequência cardíaca máxima. A tentação é mostrar mesmo assim um valor «por defeito», porque um ecrã vazio tranquiliza menos do que um número.",
            "Um valor inventado produz ritmos e zonas errados, apresentados com a mesma segurança de uma medição. A resposta certa é menos lisonjeira: dizer que o dado falta e propor um teste.",
          ],
        },
        {
          h: "5. Que regra de progressão aplica, e o que faz com uma dor?",
          p: [
            "A regra mais citada, não aumentar o volume em mais de 10 % por semana, foi posta à prova em pelo menos um ensaio aleatorizado. Buist e colegas (2008) distribuíram 532 corredores principiantes, que preparavam uma prova de 6,7 km, por um programa progressivo de 13 semanas construído sobre essa regra e por um programa padrão de 8 semanas. Lesões relacionadas com a corrida: 20,8 % no primeiro grupo, 20,3 % no segundo (P = 0,90).",
            "Nesses principiantes, o programa construído sobre a regra dos 10 % não reduziu, portanto, as lesões face ao programa padrão. Uma aplicação que apresenta essa regra como uma proteção afirma mais do que este ensaio encontrou. Pergunta antes como evita os saltos bruscos de carga.",
            "E pergunta o que faz com uma dor declarada. Pode aliviar a semana e encaminhar-te para um profissional de saúde. Não deve fazer um diagnóstico.",
          ],
        },
        {
          h: "6. O que acontece aos teus dados de saúde?",
          p: [
            "Frequência cardíaca, sono, peso, dores: são dados de saúde, que o direito europeu protege com mais rigor do que os outros.",
            "Três coisas leem-se na política de privacidade antes de criar uma conta: onde está alojada a base de dados, que subcontratantes recebem o quê (em especial os fornecedores de inteligência artificial) e como pedir que os teus dados sejam apagados. Uma política que não nomeia os seus subcontratantes não responde à pergunta.",
          ],
        },
        {
          h: "As nossas respostas, com os seus limites",
          p: [
            "O Pacevo é editado pelo autor deste artigo: lê o que se segue como a resposta de uma parte interessada.",
            "O plano cobre sete dias móveis e é recalculado a partir dos teus treinos reais, por regras fixas e não por um modelo de linguagem. O calendário mostra o raciocínio que leva ao plano: objetivo, último treino, motivos do alívio.",
            "Com o Premium e durante o período de teste, o treino segue para o teu relógio: Garmin, COROS, Suunto, Wahoo, Amazfit ou Huawei. O Apple Watch recebe-o através de uma app de iPhone de terceiros, Intervals Companion. O Polar não recebe o treino: as tuas corridas chegam ao Pacevo e segues o teu treino na aplicação. Sobre a intensidade, a nossa resposta é limitada: o Pacevo relê, através do intervals.icu, os traçados GPS registados pelo teu relógio e não corrige nenhum dos seus erros.",
            "Nenhuma velocidade aeróbia máxima nem frequência cardíaca máxima por defeito é mostrada como se fosse uma medição: quando o dado falta, a aplicação di-lo.",
            "Uma zona dolorosa declarada com 4 em 10 ou mais retira um treino de qualidade ao orçamento da semana em curso. A aplicação não faz nenhum diagnóstico.",
            "A base de dados está alojada na União Europeia, em Frankfurt. As análises redigidas por inteligência artificial transmitem dados de treino à Google (Gemini); a lista completa de subcontratantes está na nossa página de privacidade.",
            "Agora, os nossos limites. Garmin e Polar podem ligar-se diretamente ao Pacevo; para os outros relógios, precisas de uma conta intervals.icu. Com a Garmin ou o Polar ligados diretamente, os teus treinos anteriores não chegam, e os seguintes chegam sem o traçado GPS. Ligar a Garmin diretamente também interrompe definitivamente os textos redigidos pela IA. Se fazes questão dos teus traçados ou desses textos, passa pelo intervals.icu, tanto com a Garmin como com o Polar. O ciclocomputador Hammerhead também se liga diretamente, só para as tuas saídas de bicicleta: as dos últimos 30 dias também chegam, mas também sem traçado GPS. O treino de força não é enviado para o pulso. E o Pacevo não publica nenhum número de resultados, nem taxas de sucesso nem minutos ganhos: ainda não tem nenhum medido.",
          ],
        },
        {
          h: "O que este artigo não faz",
          p: [
            "Não classifica as aplicações do mercado. Uma classificação feita por um dos classificados não vale nada, e as suas funções mudam mais depressa do que um artigo.",
            "As seis perguntas, essas, não perdem validade: fá-las a cada uma, durante o seu período de experiência, antes de pagar.",
          ],
        },
      ],
    },
  },
};

export const traductionArticle = (lang: Lang, slug: string) =>
  ARTICLES_I18N[lang]?.[slug];
