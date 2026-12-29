import { ApiContextEnum } from '#common/enums'
import { useFetch } from '#common/helpers/index.js'

export class HomeService {
  async getHome() {
    const { data } = await useFetch({
      endpoint: 'webapi.getLaunchData',
      context: ApiContextEnum.WEB6DOT0,
      params: {}
    })

    return data
  }
}
