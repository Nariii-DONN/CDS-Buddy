export const syllabus = [
 {id:"english",name:"English",weight:33.33,topics:[
  ["Grammar foundations",["Parts of speech","Nouns and pronouns","Verbs and auxiliaries","Adjectives and adverbs","Articles","Prepositions","Conjunctions","Subject–verb agreement"]],
  ["Sentence skills",["Tenses","Active and passive voice","Direct and indirect speech","Sentence improvement","Spotting errors","Sentence completion","Jumbled sentences"]],
  ["Vocabulary",["Synonyms","Antonyms","Idioms and phrases","One-word substitution","Word usage","Spelling"]],
  ["Comprehension",["Reading comprehension","Cloze test","Contextual vocabulary"]]
 ]},
 {id:"gk",name:"General Knowledge",weight:33.33,topics:[
  ["History",["Ancient India","Indus Valley Civilization","Vedic period","Maurya and Gupta","Buddhism and Jainism","Medieval India","Delhi Sultanate","Mughal Empire","Bhakti and Sufi movements","Modern India","Revolt of 1857","Indian National Movement","Gandhian era","World history basics"]],
  ["Geography",["Earth and its structure","Latitude and longitude","Geomorphology","Climate and weather","Indian physiography","Rivers and lakes","Soils and agriculture","Minerals and industries","Indian monsoon","World geography","Oceans and important straits"]],
  ["Polity",["Constitution and Preamble","Fundamental Rights","Directive Principles","Fundamental Duties","President and Vice-President","Prime Minister and Council","Parliament","Supreme Court and High Courts","Governor and Chief Minister","Constitutional bodies","Election Commission","Local government","Emergency provisions"]],
  ["General Science",["Physics: motion and force","Physics: work energy and power","Physics: heat and light","Physics: sound","Physics: electricity and magnetism","Chemistry: atoms and molecules","Chemistry: periodic table","Chemistry: acids bases and salts","Chemistry: metals and non-metals","Biology: cell and tissues","Biology: human body systems","Biology: nutrition and diseases","Environment and ecology"]],
  ["Economy",["Basic economic concepts","GDP and national income","Inflation","Banking and RBI","Budget and taxation","Fiscal and monetary policy","Poverty and unemployment","Agriculture and industry"]],
  ["Current affairs and defence",["National affairs","International affairs","Indian Army","Indian Navy and Air Force","Defence exercises","Missiles and defence technology","Appointments and awards","Sports","Books and authors","Science and technology","International organisations"]]
 ]},
 {id:"maths",name:"Elementary Mathematics",weight:33.34,topics:[
  ["Arithmetic",["Number system","Fractions and decimals","HCF and LCM","Ratio and proportion","Percentage","Profit and loss","Simple interest","Compound interest","Time and work","Time speed and distance","Unitary method","Logarithms"]],
  ["Algebra",["Basic operations","Polynomials and factorisation","Remainder theorem","Linear equations","Simultaneous equations","Quadratic equations","Roots and coefficients","Linear inequalities","Indices and laws of exponents"]],
  ["Trigonometry",["Trigonometric ratios","Standard angles","Trigonometric identities","Trigonometric tables","Heights and distances"]],
  ["Geometry",["Lines and angles","Parallel lines","Triangles and congruence","Similarity","Medians and altitudes","Quadrilaterals","Circles and tangents","Loci"]],
  ["Mensuration",["Perimeter and area","Triangle and quadrilateral area","Circle area","Cuboid","Cube","Cylinder","Cone","Sphere"]],
  ["Statistics",["Data collection and tabulation","Frequency distribution","Bar charts and pie charts","Histograms and frequency polygons","Mean","Median","Mode"]]
 ]}
];
export const WEEKDAYS=["Monday","Tuesday","Wednesday","Thursday","Friday","Saturday","Sunday"];
export const TIMETABLE_SUBJECTS=["English","GK","Mathematics","Revision","Mock Test","Other"];
export const emptyTimetable=()=>Object.fromEntries(WEEKDAYS.map(d=>[d,[]]));
export const initialState={progress:{},tests:[],questions:[],papers:[],timetable:emptyTimetable(),dailyLogs:{},preparationStartDate:"",preparationStartedAt:0,settings:{examDate:"2027-04-11"}};
