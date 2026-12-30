import { AlbumController, ArtistController, SearchController, SongController } from '#modules/index'
import { HomeController } from '#modules/home/controllers/home.controller'
import { PlaylistController } from '#modules/playlists/controllers'
import { TrendingController } from '#modules/trending/controllers'
import { App } from './app'

const app = new App([
  new SearchController(),
  new SongController(),
  new AlbumController(),
  new ArtistController(),
  new PlaylistController(),
  new HomeController(),
  new TrendingController()
]).getApp()

export default app
