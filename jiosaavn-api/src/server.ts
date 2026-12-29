import { AlbumController, ArtistController, SearchController, SongController } from '#modules/index'
import { HomeController } from '#modules/home/controllers/home.controller'
import { PlaylistController } from '#modules/playlists/controllers'
import { App } from './app'

const app = new App([
  new SearchController(),
  new SongController(),
  new AlbumController(),
  new ArtistController(),
  new PlaylistController(),
  new HomeController()
]).getApp()

export default app
