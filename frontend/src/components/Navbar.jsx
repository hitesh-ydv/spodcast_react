import { useCallback, useContext, useEffect, useRef, useState } from "react";
import HomeFill from "../assets/home-fill.svg";
import Home from "../assets/home.svg";
import Bell from "../assets/bell-fill.svg";
import Search from "../assets/search.svg";
import Close from "../assets/close.svg";
import Share from "../assets/share.svg";
import { useNavigate, useLocation } from "react-router-dom";
import { Menu, MenuButton, MenuItem, MenuItems } from '@headlessui/react'
import axios from "axios";
import { useSearch } from "../context/SearchContext";
import toast, { Toaster } from 'react-hot-toast';
import { motion } from "framer-motion";
import { useLibrary } from "@/context/LibraryContext";
import { useRecent } from "@/context/RecentContext";
import { broadcastLogout } from "../utils/logoutChannel";
import { useRoom } from "../context/RoomContext";
import RoomModal from "./RoomModal";
import { Users, Radio } from "lucide-react";

const URL = import.meta.env.VITE_API_URL2;

export default function Navbar() {

    const navigate = useNavigate();
    const { setQuery } = useSearch();
    const { clearLibraryData } = useLibrary();
    const { clearRecentPlayed } = useRecent();

    const inputRef = useRef(null);

    const [user, setUser] = useState(null);
    const [searchText, setSearchText] = useState("");
    const [isRoomModalOpen, setIsRoomModalOpen] = useState(false);
    const { room } = useRoom();

    const location = useLocation();
    const isHomePage = location.pathname === "/";

    const notify = () => toast.success('Link Copied', {
        id: 'link-copied',
        style: {
            background: '#fff',
            color: '#000',
            marginBottom: '100px',
        },
        duration: 2000,
    });

    useEffect(() => {
        if (inputRef.current) {
            if (location.pathname === "/search") {
                inputRef.current.focus(); // Focus on search route
            } else {
                inputRef.current.blur(); // Remove focus when not on search route

            }
        }
    }, [location.pathname]);

    useEffect(() => {
        const fetchUser = async () => {
            const token = localStorage.getItem("token");
            if (!token) return;

            try {
                const res = await axios.get(`${URL}/api/user/me`, {
                    headers: {
                        Authorization: `Bearer ${token}`,
                    },
                });
                setUser(res.data.user); // { name, email, userid }
            } catch (err) {
                console.error("Failed to fetch user:", err);
            }
        };

        fetchUser();
    }, []);

    // const handleFocus = (e) => {
    //     navigate("/search"); // navigate to your search route
    // };

    const handleSearch = (e) => {
        const value = e.target.value;
        setQuery(value);
    };


    const handleFocus2 = () => {
        navigate("/"); // navigate to your search route
        setSearchText("");
    };

    const handleLogout = () => {
        localStorage.removeItem("token");
        localStorage.removeItem("user");

        broadcastLogout();

        navigate("/login", { replace: true });
    };

    const handleInputChange = (e) => {
        const query = e.target.value;
        setSearchText(query);

        // run your search logic
        handleSearch(e);

        // navigate to /search only if query > 0 and not already on /search
        if (query.length > 0 && location.pathname !== "/search") {
            navigate("/search");
        }
    };

    const handleFocus = () => {
        navigate("/search")
    }

    return (
        <nav className="w-full flex items-center justify-between px-3 py-2 pr-4 text-white h-16">

            {/* Left Section */}
            <div className="flex items-center flex-1 min-w-0">
                <div className="ml-2.5 hidden min-[700px]:block">
                    <img
                        src="https://storage.googleapis.com/pr-newsroom-wp/1/2023/05/Spotify_Primary_Logo_RGB_White.png"
                        alt="Spotify"
                        className="w-8 h-8 cursor-pointer"
                        draggable={false}
                        onClick={handleFocus2}
                        onDragStart={(e) => e.preventDefault()}
                    />
                </div>
            </div>

            {/* Middle Section (Centered) */}
            <div className="flex items-center justify-center gap-2 h-full flex-1 max-w-[650px] mx-auto px-2">

                <button onClick={handleFocus2} className="duration-300 hover:scale-105 w-12 min-w-12 h-12 bg-[#151520] p-2 rounded-full hover:bg-[#1d1d2f] cursor-pointer transition-all flex items-center justify-center shrink-0">
                    <img
                        src={isHomePage ? HomeFill : Home}
                        alt="Home"
                        draggable={false}
                        onDragStart={(e) => e.preventDefault()}
                    />
                </button>
                {/* Search Bar */}
                <div
                    className="
        flex flex-1 min-w-[220px] max-w-[550px]
        items-center h-full
        rounded-full
        bg-[#151520]
        hover:bg-[#1d1d2f]
        focus-within:bg-[#1d1d2f]
        transition-all duration-200
        px-3
        border border-transparent
        focus-within:border-[rgba(255,255,255,0.08)]
        focus-within:ring-1
        focus-within:ring-[rgba(255,255,255,0.05)]
    "
                >
                    {/* Search Icon */}
                    <img
                        src={Search}
                        alt="Search"
                        className="h-8 w-8 shrink-0"
                        draggable={false}
                        onDragStart={(e) => e.preventDefault()}
                    />

                    {/* Input */}
                    <input
                        ref={inputRef}
                        type="text"
                        placeholder="What do you want to play?"
                        value={searchText}
                        onChange={handleInputChange}
                        onClick={handleFocus}
                        className="
            ml-3
            flex-1
            min-w-0
            bg-transparent
            outline-none
            text-white
            placeholder-[#adadad]
            font-semibold
        "
                    />

                    {/* Clear Button */}
                    {searchText && (
                        <button
                            onClick={() => {
                                setSearchText("");
                                inputRef.current?.focus();
                            }}
                            className="
                ml-2
                flex
                h-8
                w-8
                shrink-0
                items-center
                justify-center
                rounded-full
                hover:bg-[#2a2a2a]
                transition
            "
                        >
                            <img
                                src={Close}
                                alt="Clear"
                                className="h-6 w-6 cursor-pointer"
                            />
                        </button>
                    )}

                    {/* Divider */}
                    <div className="mx-2 hidden h-6 w-px shrink-0 bg-[#adadad] min-[1250px]:block" />

                    {/* Share */}
                    <img
                        onClick={() => {
                            navigator.clipboard.writeText(window.location.origin);
                            notify();
                        }}
                        src={Share}
                        alt="Share"
                        className="
            hidden
            min-[1250px]:block
            h-8
            shrink-0
            cursor-pointer
            rounded-full
            p-1
            hover:bg-[#2c2c47]
        "
                    />

                    <Toaster position="bottom-center" />
                </div>
            </div>

            {/* Right Section */}
            <div className="flex items-center justify-end flex-1 min-w-0 gap-4 sm:gap-6">
                {/* Listen Together / Party Room Button (left side of Bell button) */}
                <button
                    onClick={() => setIsRoomModalOpen(true)}
                    title={room?.isConnected ? `Live Session: Room ${room.code}` : "Listen Together with Friends"}
                    className={`cursor-pointer transition-all duration-200 flex items-center gap-2 rounded-full font-semibold text-xs ${
                        room?.isConnected
                            ? "bg-[#1ed760]/15 hover:bg-[#1ed760]/25 text-[#1ed760] border border-[#1ed760]/40 px-3 py-1.5 shadow-lg shadow-[#1ed760]/10"
                            : "bg-[#151520] hover:bg-[#1d1d2f] text-zinc-300 hover:text-white p-2 border border-transparent hover:border-white/10"
                    }`}
                >
                    {room?.isConnected ? (
                        <>
                            <span className="relative flex h-2 w-2">
                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#1ed760] opacity-75"></span>
                                <span className="relative inline-flex rounded-full h-2 w-2 bg-[#1ed760]"></span>
                            </span>
                            <Radio className="w-4 h-4 text-[#1ed760] animate-pulse" />
                            <span className="hidden min-[600px]:inline">
                                Party ({room.participants?.length || 1})
                            </span>
                        </>
                    ) : (
                        <Users className="w-5 h-5" />
                    )}
                </button>

                <RoomModal
                    isOpen={isRoomModalOpen}
                    onClose={() => setIsRoomModalOpen(false)}
                />

                <img src={Bell} onClick={() => navigate("/notifications")} alt="Notifications" className="h-8 w-8 cursor-pointer p-1 rounded-full hidden min-[850px]:block" />
                <Menu>
                    <MenuButton
                        className="cursor-pointer w-10 h-10 inline-flex items-center justify-center rounded-full bg-gray-800 p-1
                   text-sm font-semibold text-white shadow-inner shadow-white/10 
                   focus:outline-none data-hover:bg-gray-700 data-open:bg-gray-700"
                    >
                        {user?.avatar ? (
                            <motion.div
                                initial={{ opacity: 0 }}
                                whileInView={{ opacity: 1 }}
                                viewport={{ once: true }} // ✅ animate only first time it appears
                                transition={{ duration: 0.5, ease: "easeOut" }}
                            >
                                <img
                                    src={user.avatar}
                                    alt="Profile"
                                    className="w-full h-full object-cover rounded-full"
                                />
                            </motion.div>
                        ) : (
                            user?.name ? user.name.charAt(0).toUpperCase() : ""
                        )}
                    </MenuButton>

                    <MenuItems
                        anchor="bottom end"
                        className="z-43567 w-48 origin-top-right rounded-sm border border-white/5 bg-[#282828] p-1 text-sm/6 text-white transition duration-100 ease-out [--anchor-gap:--spacing(1)] focus:outline-none data-closed:scale-95"
                    >
                        <MenuItem>
                            <button onClick={() => navigate(`/user/${user.google_id}`)} className="group flex w-full font-semibold text-base items-center gap-2 rounded-sm px-3 py-1.5 data-focus:bg-white/10">
                                Profile
                            </button>
                        </MenuItem>
                        <MenuItem>
                            <button className="hover:underline relative group flex w-full font-semibold text-base items-center gap-2 rounded-sm px-3 py-1.5 data-focus:bg-white/10">
                                Download
                                <svg className="absolute right-3" width="18px" height="18px" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                                    <path d="M21 9L21 3M21 3H15M21 3L13 11M10 5H7.8C6.11984 5 5.27976 5 4.63803 5.32698C4.07354 5.6146 3.6146 6.07354 3.32698 6.63803C3 7.27976 3 8.11984 3 9.8V16.2C3 17.8802 3 18.7202 3.32698 19.362C3.6146 19.9265 4.07354 20.3854 4.63803 20.673C5.27976 21 6.11984 21 7.8 21H14.2C15.8802 21 16.7202 21 17.362 20.673C17.9265 20.3854 18.3854 19.9265 18.673 19.362C19 18.7202 19 17.8802 19 16.2V14" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
                                </svg>
                            </button>
                        </MenuItem>
                        <MenuItem>
                            <button className="group flex w-full font-semibold text-base items-center gap-2 rounded-sm px-3 py-1.5 data-focus:bg-white/10">
                                Settings
                            </button>
                        </MenuItem>
                        <div className="my-1 h-px bg-white/5" />
                        <MenuItem>
                            <button onClick={handleLogout} className="group flex w-full items-center text-base gap-2 font-semibold rounded-sm px-3 py-1.5 data-focus:bg-white/10">

                                Logout

                            </button>
                        </MenuItem>
                    </MenuItems>
                </Menu>
            </div>
        </nav>
    );
}

