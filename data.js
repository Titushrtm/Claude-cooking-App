// Zutaten-Katalog: deutscher Name -> englische Aliase (für TheMealDB).
// Der erste Alias wird für die Datenbank-Suche verwendet.
window.CATALOG = {
  "Fleisch & Fisch": {
    "Hähnchen": ["Chicken", "Chicken Breast", "Chicken Breasts", "Chicken Thighs", "Chicken Legs", "Chicken Wings"],
    "Rinderhack": ["Minced Beef", "Beef Mince", "Ground Beef", "Mince"],
    "Rindfleisch": ["Beef", "Beef Brisket", "Stewing Beef", "Beef Fillet", "Steak"],
    "Schweinefleisch": ["Pork", "Pork Chops", "Pork Belly", "Pork Tenderloin"],
    "Speck": ["Bacon", "Pancetta", "Smoked Bacon"],
    "Würstchen": ["Sausages", "Chorizo", "Sausage"],
    "Schinken": ["Ham", "Prosciutto", "Parma Ham"],
    "Lamm": ["Lamb", "Lamb Mince", "Lamb Leg", "Lamb Shoulder"],
    "Lachs": ["Salmon", "Smoked Salmon"],
    "Thunfisch": ["Tuna"],
    "Garnelen": ["Prawns", "King Prawns", "Raw King Prawns", "Shrimp"],
    "Weißfisch": ["White Fish", "Cod", "Haddock", "White Fish Fillets"]
  },
  "Milchprodukte & Eier": {
    "Eier": ["Eggs", "Egg", "Egg Yolks", "Egg White", "Free-range Egg"],
    "Milch": ["Milk", "Whole Milk", "Semi-skimmed Milk"],
    "Butter": ["Butter", "Unsalted Butter", "Salted Butter"],
    "Sahne": ["Double Cream", "Heavy Cream", "Single Cream", "Whipping Cream", "Cream"],
    "Saure Sahne": ["Sour Cream", "Creme Fraiche", "Crème Fraîche"],
    "Joghurt": ["Yogurt", "Greek Yogurt", "Natural Yoghurt", "Yoghurt"],
    "Käse": ["Cheese", "Cheddar Cheese", "Gruyère", "Grated Cheese"],
    "Parmesan": ["Parmesan", "Parmesan Cheese", "Parmigiano-reggiano"],
    "Mozzarella": ["Mozzarella", "Mozzarella Balls"],
    "Feta": ["Feta"],
    "Frischkäse": ["Cream Cheese", "Ricotta", "Mascarpone"]
  },
  "Gemüse": {
    "Zwiebeln": ["Onion", "Onions", "Red Onions", "Red Onion", "Shallots", "Spring Onions"],
    "Knoblauch": ["Garlic", "Garlic Clove", "Garlic Cloves"],
    "Tomaten": ["Tomatoes", "Tomato", "Cherry Tomatoes", "Plum Tomatoes"],
    "Kartoffeln": ["Potatoes", "Potato", "Floury Potatoes", "New Potatoes", "Baby New Potatoes"],
    "Süßkartoffeln": ["Sweet Potatoes", "Sweet Potato"],
    "Karotten": ["Carrots", "Carrot"],
    "Paprika": ["Red Pepper", "Green Pepper", "Yellow Pepper", "Bell Pepper", "Peppers"],
    "Pilze": ["Mushrooms", "Chestnut Mushroom", "Button Mushrooms"],
    "Spinat": ["Spinach", "Baby Spinach"],
    "Zucchini": ["Courgettes", "Zucchini", "Courgette"],
    "Aubergine": ["Aubergine", "Eggplant"],
    "Brokkoli": ["Broccoli"],
    "Blumenkohl": ["Cauliflower"],
    "Gurke": ["Cucumber"],
    "Salat": ["Lettuce", "Little Gem Lettuce", "Rocket"],
    "Lauch": ["Leek", "Leeks"],
    "Sellerie": ["Celery"],
    "Erbsen": ["Peas", "Frozen Peas"],
    "Mais": ["Sweetcorn", "Corn"],
    "Kohl": ["Cabbage", "Red Cabbage", "Savoy Cabbage"],
    "Chili": ["Chilli", "Red Chilli", "Green Chilli", "Chillies"],
    "Avocado": ["Avocado"],
    "Ingwer": ["Ginger", "Ginger Paste", "Ground Ginger"]
  },
  "Obst": {
    "Zitronen": ["Lemon", "Lemons", "Lemon Juice", "Lemon Zest"],
    "Limetten": ["Lime", "Limes", "Lime Juice"],
    "Äpfel": ["Apples", "Apple", "Bramley Apples"],
    "Bananen": ["Banana", "Bananas"],
    "Beeren": ["Strawberries", "Raspberries", "Blueberries"],
    "Orangen": ["Orange", "Oranges", "Orange Zest"]
  },
  "Vorrat": {
    "Reis": ["Rice", "Basmati Rice", "Long Grain Rice", "Risotto Rice", "Jasmine Rice"],
    "Nudeln": ["Spaghetti", "Pasta", "Penne Rigate", "Linguine Pasta", "Fettuccine", "Tagliatelle", "Macaroni", "Lasagne Sheets"],
    "Asia-Nudeln": ["Egg Noodles", "Rice Noodles", "Udon Noodles", "Noodles"],
    "Mehl": ["Plain Flour", "Flour", "Self-raising Flour", "Bread Flour"],
    "Brot": ["Bread", "Breadcrumbs", "Ciabatta", "Baguette", "Tortillas", "Flour Tortilla"],
    "Zucker": ["Sugar", "Caster Sugar", "Brown Sugar", "Granulated Sugar", "Icing Sugar"],
    "Linsen": ["Lentils", "Red Lentils", "Green Lentils"],
    "Kichererbsen": ["Chickpeas"],
    "Bohnen": ["Kidney Beans", "Black Beans", "Cannellini Beans", "Butter Beans", "Green Beans"],
    "Dosentomaten": ["Chopped Tomatoes", "Tinned Tomatos", "Canned Tomatoes", "Passata"],
    "Tomatenmark": ["Tomato Puree", "Tomato Paste"],
    "Kokosmilch": ["Coconut Milk", "Coconut Cream"],
    "Brühe": ["Chicken Stock", "Vegetable Stock", "Beef Stock", "Stock"],
    "Sojasauce": ["Soy Sauce", "Dark Soy Sauce", "Light Soy Sauce"],
    "Honig": ["Honey"],
    "Essig": ["Vinegar", "White Wine Vinegar", "Red Wine Vinegar", "Balsamic Vinegar", "Rice Vinegar"],
    "Senf": ["Mustard", "Dijon Mustard", "English Mustard"],
    "Backpulver": ["Baking Powder", "Bicarbonate Of Soda"],
    "Nüsse": ["Peanuts", "Almonds", "Cashew Nuts", "Walnuts", "Pine Nuts", "Peanut Butter"],
    "Weißwein": ["White Wine", "Dry White Wine"],
    "Rotwein": ["Red Wine"]
  },
  "Kräuter & Gewürze": {
    "Basilikum": ["Basil", "Basil Leaves", "Fresh Basil"],
    "Petersilie": ["Parsley", "Flat Leaf Parsley"],
    "Koriander": ["Coriander", "Coriander Leaves", "Cilantro", "Ground Coriander"],
    "Thymian": ["Thyme", "Fresh Thyme"],
    "Rosmarin": ["Rosemary"],
    "Oregano": ["Oregano", "Dried Oregano"],
    "Paprikapulver": ["Paprika", "Smoked Paprika"],
    "Kreuzkümmel": ["Cumin", "Ground Cumin", "Cumin Seeds"],
    "Chilipulver": ["Chilli Powder", "Cayenne Pepper", "Chilli Flakes"],
    "Currypulver": ["Curry Powder", "Garam Masala", "Turmeric"],
    "Zimt": ["Cinnamon", "Cinnamon Stick"],
    "Lorbeer": ["Bay Leaf", "Bay Leaves"],
    "Muskat": ["Nutmeg"],
    "Vanille": ["Vanilla Extract", "Vanilla"]
  }
};

// Gelten immer als vorhanden.
window.BASICS_DE = ["Salz", "Pfeffer", "Öl", "Olivenöl", "Wasser"];
window.BASICS_EN = ["salt", "pepper", "black pepper", "ground black pepper", "sea salt", "salt and pepper",
  "water", "oil", "olive oil", "vegetable oil", "sunflower oil", "extra virgin olive oil", "rapeseed oil",
  "ice cubes", "boiling water", "cold water"];

// Zusätzliche deutsche Schreibweisen, damit eigene Rezepte erkannt werden.
window.SYNONYMS_DE = {
  "Hähnchen": ["hähnchenbrust", "hühnchen", "huhn", "hähnchenschenkel", "hühnerbrust", "geflügel"],
  "Rinderhack": ["hackfleisch", "hack", "gemischtes hack"],
  "Rindfleisch": ["rind", "rinderfilet", "steak", "gulasch"],
  "Schweinefleisch": ["schwein", "schnitzel", "kotelett"],
  "Speck": ["bacon", "schinkenspeck", "pancetta"],
  "Würstchen": ["wurst", "würste", "bratwurst", "chorizo"],
  "Eier": ["ei", "eigelb", "eiweiß"],
  "Sahne": ["schlagsahne", "kochsahne", "schmand"],
  "Saure Sahne": ["crème fraîche", "creme fraiche", "schmand"],
  "Joghurt": ["jogurt", "naturjoghurt"],
  "Käse": ["gouda", "emmentaler", "bergkäse", "cheddar", "reibekäse"],
  "Frischkäse": ["ricotta", "mascarpone", "quark"],
  "Zwiebeln": ["zwiebel", "schalotte", "schalotten", "frühlingszwiebel", "frühlingszwiebeln", "lauchzwiebel"],
  "Knoblauch": ["knoblauchzehe", "knoblauchzehen"],
  "Tomaten": ["tomate", "kirschtomaten", "cocktailtomaten"],
  "Kartoffeln": ["kartoffel"],
  "Süßkartoffeln": ["süßkartoffel"],
  "Karotten": ["karotte", "möhre", "möhren", "mohrrübe"],
  "Paprika": ["paprikaschote", "paprikaschoten"],
  "Pilze": ["champignons", "champignon", "pilz"],
  "Zucchini": ["zucchino"],
  "Lauch": ["porree"],
  "Gurke": ["salatgurke"],
  "Kohl": ["weißkohl", "rotkohl", "wirsing"],
  "Chili": ["chilischote", "peperoni"],
  "Zitronen": ["zitrone", "zitronensaft"],
  "Limetten": ["limette", "limettensaft"],
  "Äpfel": ["apfel"],
  "Bananen": ["banane"],
  "Orangen": ["orange"],
  "Nudeln": ["spaghetti", "penne", "pasta", "fusilli", "tagliatelle", "makkaroni", "lasagneplatten", "bandnudeln"],
  "Reis": ["basmatireis", "risottoreis", "jasminreis"],
  "Mehl": ["weizenmehl"],
  "Brot": ["brötchen", "toast", "semmelbrösel", "paniermehl", "tortilla", "tortillas", "baguette"],
  "Dosentomaten": ["gehackte tomaten", "passierte tomaten", "stückige tomaten", "tomaten aus der dose"],
  "Brühe": ["gemüsebrühe", "hühnerbrühe", "rinderbrühe", "fond"],
  "Sojasauce": ["sojasoße", "sojasosse"],
  "Bohnen": ["kidneybohnen", "grüne bohnen", "weiße bohnen"],
  "Nüsse": ["erdnüsse", "mandeln", "walnüsse", "cashewkerne", "pinienkerne"],
  "Currypulver": ["curry", "kurkuma", "garam masala"],
  "Paprikapulver": ["edelsüß", "rosenscharf"],
  "Vanille": ["vanillezucker", "vanilleschote"]
};

// Beispielrezepte, damit die App beim ersten Start nicht leer ist.
window.SAMPLE_RECIPES = [
  {
    id: "beispiel-1",
    title: "Spaghetti Carbonara",
    ingredients: ["200 g Spaghetti", "100 g Speck", "2 Eier", "50 g Parmesan", "Pfeffer"],
    steps: "Spaghetti in Salzwasser bissfest kochen.\nSpeck in einer Pfanne knusprig braten.\nEier mit geriebenem Parmesan verquirlen.\nNudeln abgießen, kurz abkühlen lassen und mit Speck und Eiermischung vermengen. Mit Pfeffer abschmecken.",
    sample: true
  },
  {
    id: "beispiel-2",
    title: "Gemüse-Omelett",
    ingredients: ["3 Eier", "1 Paprika", "1 Zwiebel", "50 g Käse", "Salz", "Öl"],
    steps: "Zwiebel und Paprika klein schneiden und in Öl anbraten.\nEier verquirlen, salzen und über das Gemüse gießen.\nKäse darüberstreuen und bei mittlerer Hitze stocken lassen.",
    sample: true
  },
  {
    id: "beispiel-3",
    title: "Tomatensuppe",
    ingredients: ["800 g Dosentomaten", "1 Zwiebel", "2 Knoblauchzehen", "500 ml Gemüsebrühe", "100 ml Sahne", "Basilikum"],
    steps: "Zwiebel und Knoblauch in Öl andünsten.\nTomaten und Brühe zugeben, 15 Minuten köcheln lassen.\nPürieren, Sahne einrühren und mit Basilikum servieren.",
    sample: true
  }
];
