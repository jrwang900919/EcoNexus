EcoNexus - Group 7 Data Visualization Team Project Phase III

Team:
M144020051 王智杰
M144020058 黃鈞浩
M144020061 黃博章

Project topic:
Global Data on Sustainable Energy. The system explores global energy transition from 2000 to 2020 through renewable energy share, economic development, energy consumption, CO2 emissions, and financial flows.

How to run:
1. Keep the folder structure unchanged.
2. Open index.html in a browser.
3. If the CSV or map cannot load because of browser security restrictions, run a local server in this folder:
   python3 -m http.server 8000
   Then open:
   http://localhost:8000

Required libraries:
- D3.js v7 loaded by CDN
- topojson-client loaded by CDN

Data:
The local dataset is stored at:
data/energy.csv

Main files:
- index.html: webpage structure and dashboard containers
- style.css: visual style and layout
- js/app.js: D3 visualization logic
- data/energy.csv: source dataset

Implemented interactions:
1. Year slider from 2000 to 2020
2. Play / pause animation
3. Choropleth world map for renewable energy share
4. Scatter plot for GDP per capita vs primary energy consumption per capita
5. Region filter
6. Country search
7. Tooltip on hover
8. Click country for national diagnosis dashboard
9. Bullet chart comparing selected country with global average

Recommended presentation scenario:
Start from the global map to identify renewable energy leaders and laggards. Then use the scatter plot to examine whether richer countries consume more energy. Finally, click a country to inspect its energy intensity, CO2 emissions, and financial flows in the national diagnosis dashboard.

Update note:
- The system now includes Design 2 as a Dynamic Trails view.
- X-axis: population-weighted GDP per capita.
- Y-axis: GDP-weighted energy intensity.
- Each line represents one region from 2000 to 2020.
- Users can drag a box on the trail chart to zoom into a specific transition period, and click a region point to filter the dashboard.
