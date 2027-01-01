# P0.5 — Validation Galaxy A15 et performances

Prévisualisation signée de test uniquement, pas une version de production. Installer l'APK issu du dernier commit intégré et noter le commit, la version Android, celle de WebView et le taux de rafraîchissement. Conserver un rapport PASS / FAIL / non testé. Ne pas remplacer un test physique par une simulation Chromium.

1. Tester démarrage hors ligne, passage arrière-plan/reprise, rotation, thème clair/sombre, choix « Système » suivi après un changement de mode du téléphone et navigation système (gestes et trois boutons), clavier et police agrandie.
2. Contrôler toutes les pages, les éléments/modalités, la roue natale et ses libellés, les marges et couleurs, les tableaux défilants, la navigation et la restauration de position.
3. Effectuer au moins 20 changements d'onglet, de jour et de mois, déployer et refermer le ciel plusieurs fois, et noter les saccades visibles. L'application n'a plus d'écran de diagnostic : utiliser la mesure ADB ci-dessous.
4. Si ADB est disponible, mesurer le rendu réel de l'activité avec `adb shell dumpsys gfxinfo org.astra.publicapp.preview reset` avant les gestes puis `adb shell dumpsys gfxinfo org.astra.publicapp.preview framestats`. Conserver le rapport et noter les éventuelles frames lentes. Le rendu du WebView peut nécessiter un profil Perfetto pour vérifier le compositeur. Aucun seuil FPS n'est déclaré atteint avant observation sur l'appareil.
5. Le rapport final doit identifier les défauts restants, et confirmer la signature, la conservation des données et la fluidité.
6. Avec un profil fictif, toucher « Sauvegarder mes données », choisir un dossier et vérifier le message « Sauvegarde enregistrée. ». Effacer les données, toucher « Restaurer une sauvegarde », choisir le fichier et vérifier que le profil et le journal sont revenus. Répéter en annulant le sélecteur, puis en tournant le téléphone pendant qu'il est ouvert.

Optimisation native : pas de nouvelle injection de safe-area lorsque les valeurs CSS n'ont pas changé ; l'injection est rejouée en fin de chargement. Éviter les mises à jour redondantes de thème et de padding clavier.
## Commit-linked evidence

Startup, speed and memory: [Galaxy A15 measurements, 2027-01-01](a15-measurements-2027-01-01.md).

For each physical validation, keep a separate dated report with the integrated commit SHA, workflow run URL, APK artifact name and SHA-256 digest, device model, Android version, WebView version, TalkBack version, and tester. Record PASS, FAIL, or NOT RUN for each original checklist item. For TalkBack, explicitly test focus order, accessible names, navigation, dialogs and closing actions, chart alternatives, enlarged text, and gesture/keyboard interactions where applicable. Attach reproducible steps and observations for failures. A missing report is NOT VERIFIED, never PASS. Avoid personal profiles and identifying information in captured evidence.
