import bcrypt from "bcryptjs";
import User from "../models/User.js";
import Movie from "../models/Movie.js";
import Theatre from "../models/Theatre.js";
import Show from "../models/Show.js";

export const seedDatabase = async () => {
  try {
    // 1. Seed Default Admin User
    const adminEmail = process.env.ADMIN_EMAIL || "admin@gmail.com";
    const adminPassword = process.env.ADMIN_PASSWORD || "12345678";

    const existingAdmin = await User.findOne({ email: adminEmail.toLowerCase() });
    if (!existingAdmin) {
      // User model pre-save hook handles hashing
      await User.create({
        name: "Cinema Administrator",
        email: adminEmail.toLowerCase(),
        password: adminPassword,
        role: "admin",
        phone: "+91 9876543210",
      });
      console.log(`[Seed]: Default Admin account seeded: ${adminEmail}`);
    }

    // 2. Seed Movies if none exist
    const movieCount = await Movie.countDocuments();
    let movies = [];
    if (movieCount === 0) {
      movies = await Movie.insertMany([
        {
          title: "Leo",
          slug: "leo",
          image: "/assets/leo.jpg",
          backdrop: "/assets/hero.jpg",
          tagline: "Bloody Sweet",
          rating: "8.5 / 10",
          genre: "Action Thriller",
          language: "Tamil",
          duration: "2h 44m",
          price: 180,
          description:
            "Parthiban is a mild-mannered cafe owner in Himachal Pradesh who gets entangled in a dangerous underworld conflict. As ruthless gangsters track him down, secrets about his past emerge in this action-packed thriller directed by Lokesh Kanagaraj.",
          cast: [
            { name: "Thalapathy Vijay", role: "Parthiban / Leo Das" },
            { name: "Trisha Krishnan", role: "Sathya" },
            { name: "Sanjay Dutt", role: "Antony Das" },
            { name: "Arjun Sarja", role: "Harold Das" },
          ],
          status: "now_showing",
          releaseDate: "Now Showing",
          isTrending: true,
        },
        {
          title: "Vikram",
          slug: "vikram",
          image: "/assets/vikram.jpg",
          backdrop: "/assets/hero.jpg",
          tagline: "Hitlist Begins",
          rating: "9.0 / 10",
          genre: "Action Crime",
          language: "Tamil",
          duration: "2h 53m",
          price: 180,
          description:
            "A high-octane action thriller following a special black-ops squad led by Amar investigating a series of masked vigilante murders linked to a deadly drug syndicate controlled by Rolex and Sandhanam.",
          cast: [
            { name: "Kamal Haasan", role: "Agent Vikram" },
            { name: "Vijay Sethupathi", role: "Santhanam" },
            { name: "Fahadh Faasil", role: "Amar" },
            { name: "Suriya", role: "Rolex" },
          ],
          status: "now_showing",
          releaseDate: "Now Showing",
          isTrending: true,
        },
        {
          title: "Jailer",
          slug: "jailer",
          image: "/assets/jailer.jpg",
          backdrop: "/assets/hero.jpg",
          tagline: "Hukum - Tiger Ka Hukum",
          rating: "8.8 / 10",
          genre: "Action Comedy",
          language: "Tamil",
          duration: "2h 48m",
          price: 180,
          description:
            "Muthuvel Pandian is a retired jailer living a quiet domestic life. When his police officer son vanishes while investigating an idol smuggling ring, Tiger Muthuvel Pandian steps back into action.",
          cast: [
            { name: "Rajinikanth", role: "Muthuvel Pandian (Tiger)" },
            { name: "Vinayakan", role: "Varman" },
            { name: "Mohanlal", role: "Mathew" },
            { name: "Shiva Rajkumar", role: "Narasimha" },
          ],
          status: "now_showing",
          releaseDate: "Now Showing",
          isTrending: true,
        },
        {
          title: "Karuppu",
          slug: "karuppu",
          image: "/assets/karuppu.jpg",
          backdrop: "/assets/hero.jpg",
          tagline: "The Legend of Justice",
          rating: "8.4 / 10",
          genre: "Drama Thriller",
          language: "Tamil",
          duration: "2h 30m",
          price: 180,
          description:
            "A gripping narrative exploring rural justice, courage, and resilience against corrupt local forces in deep Tamil Nadu.",
          cast: [
            { name: "Suriya", role: "Karuppu" },
            { name: "Pooja Hegde", role: "Madhavi" },
            { name: "Prakash Raj", role: "Periyavar" },
          ],
          status: "now_showing",
          releaseDate: "Now Showing",
          isTrending: true,
        },
        {
          title: "Jananayagan",
          slug: "jananayagan",
          image: "/assets/jananayagan.jpg",
          backdrop: "/assets/hero.jpg",
          tagline: "Voice of the People",
          rating: "Upcoming",
          genre: "Political Drama",
          language: "Tamil",
          duration: "2h 35m",
          price: 200,
          description: "An intense political drama showcasing the rise of an honest grassroot leader against powerful dynastic rule.",
          status: "coming_soon",
          releaseDate: "Dec 2026",
          isTrending: false,
        },
        {
          title: "DC Universe",
          slug: "dc",
          image: "/assets/dc.jpg",
          backdrop: "/assets/hero.jpg",
          tagline: "Gods and Monsters",
          rating: "Upcoming",
          genre: "Superhero Action",
          language: "English / Tamil",
          duration: "2h 40m",
          price: 250,
          description: "A brand-new cinematic chapter introducing iconic superheroes battling cosmic threats across parallel dimensions.",
          status: "coming_soon",
          releaseDate: "Oct 2026",
          isTrending: false,
        },
        {
          title: "BENZ",
          slug: "benz",
          image: "/assets/benz.jpg",
          backdrop: "/assets/hero.jpg",
          tagline: "Full Speed Ahead",
          rating: "Upcoming",
          genre: "Action Thriller",
          language: "Tamil",
          duration: "2h 20m",
          price: 200,
          description: "A stylish high-octane heist thriller involving modified luxury supercars, undercover agents, and revenge.",
          status: "coming_soon",
          releaseDate: "Nov 2026",
          isTrending: false,
        },
      ]);
      console.log(`[Seed]: Seeded ${movies.length} movies.`);
    } else {
      movies = await Movie.find();
    }

    // 3. Seed Theatres if none exist
    const theatreCount = await Theatre.countDocuments();
    let theatres = [];
    if (theatreCount === 0) {
      theatres = await Theatre.insertMany([
        {
          name: "PVR Cinemas - Grand Galaxia",
          slug: "pvr",
          location: "Anna Nagar, Chennai",
          city: "Chennai",
          distance: "2.4 km away",
          amenities: ["4K Dolby Atmos", "Recliner Seats", "Food Court", "Valet Parking"],
          screenType: "IMAX 3D & 4K Laser",
        },
        {
          name: "INOX Multiplex - City Mall",
          slug: "inox",
          location: "Royapettah, Chennai",
          city: "Chennai",
          distance: "4.1 km away",
          amenities: ["Dolby 7.1", "Laser Projection", "Gourmet Snacks", "VIP Lounge"],
          screenType: "LUXE Screen",
        },
        {
          name: "AGS Cinemas - IT Corridor",
          slug: "ags",
          location: "OMR, Navalur, Chennai",
          city: "Chennai",
          distance: "6.8 km away",
          amenities: ["4K Projection", "Gourmet Snack Bar", "Spacious Seats"],
          screenType: "Dolby Atmos",
        },
        {
          name: "Luxe Cinemas - Velocity Mall",
          slug: "luxe",
          location: "Velachery, Chennai",
          city: "Chennai",
          distance: "8.2 km away",
          amenities: ["RGB Laser", "IMAX Screen", "VIP Lounge", "Cafe"],
          screenType: "IMAX Experience",
        },
      ]);
      console.log(`[Seed]: Seeded ${theatres.length} theatres.`);
    } else {
      theatres = await Theatre.find();
    }

    // 4. Seed Shows if none exist
    const showCount = await Show.countDocuments();
    if (showCount === 0) {
      const nowShowingMovies = movies.filter((m) => m.status === "now_showing");
      const dates = ["Today", "Tomorrow", "Sunday"];
      const timeSlots = [
        { time: "10:00 AM", status: "Available", type: "4K Dolby" },
        { time: "02:00 PM", status: "Fast Filling", type: "IMAX 3D" },
        { time: "06:00 PM", status: "Fast Filling", type: "4K Laser" },
        { time: "10:00 PM", status: "Available", type: "Dolby Atmos" },
      ];

      const showsToInsert = [];

      for (const movie of nowShowingMovies) {
        for (const theatre of theatres) {
          for (const date of dates) {
            for (const slot of timeSlots) {
              // Pre-fill realistic booked seats for realistic demo
              const preBooked = slot.status === "Fast Filling" ? ["A3", "A4", "B5", "C2", "D7"] : ["A1", "B2"];

              showsToInsert.push({
                movie: movie._id,
                theatre: theatre._id,
                showDate: date,
                showTime: slot.time,
                screenName: `${theatre.name.split("-")[0].trim()} Screen 1`,
                screenType: slot.type,
                pricing: {
                  regular: movie.price || 180,
                  premium: (movie.price || 180) + 40,
                  recliner: 350,
                },
                bookedSeats: preBooked,
                totalSeats: 40,
                status: slot.status,
              });
            }
          }
        }
      }

      await Show.insertMany(showsToInsert);
      console.log(`[Seed]: Seeded ${showsToInsert.length} showtime schedules across movies and theatres.`);
    }
  } catch (error) {
    console.error(`[Seed Database Error]: ${error.message}`);
  }
};

export default seedDatabase;
