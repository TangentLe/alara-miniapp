const explanationTable = require('../../utils/explanation-table')

Component({
  data: { table: null },
  properties: {
    text: { type: String, value: '', observer(text) {
      const table = explanationTable(text)
      if (table || this.data.table) this.setData({ table })
    } },
    highlight: { type: String, optionalTypes: [Array], value: '' }
  }
})
