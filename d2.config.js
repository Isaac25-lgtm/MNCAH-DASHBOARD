/** @type {import('@dhis2/cli-app-scripts').D2Config} */
const config = {
    type: 'app',
    name: 'mncah-epi-dashboard',
    title: 'MNCAH & EPI Performance',
    description:
        'Ministry of Health Uganda: maternal, newborn, child and adolescent health and immunisation performance, MPDSR, data quality, maps and exports. Data shown follows each user\'s eHMIS permissions.',
    minDHIS2Version: '2.40',
    entryPoints: {
        app: './src/App.tsx',
    },
}

module.exports = config
